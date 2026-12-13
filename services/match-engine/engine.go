package main

import (
	"errors"
	"fmt"
	"math"
	"math/rand/v2"
	"sort"
	"time"
)

type playerPerf struct {
	team       string
	player     SquadPlayer
	goals      int
	assists    int
	saves      int
	matchScore float64
}

func formatMatchMinute(minute int) string {
	if minute > 90 {
		return fmt.Sprintf("90+%d'", minute-90)
	}
	return fmt.Sprintf("%d'", minute)
}

func pickGoalFlavor(rng *rand.Rand, scorer SquadPlayer, minute int, isEqualizer, isGoAhead bool) string {
	if minute >= 87 && (isEqualizer || isGoAhead) {
		return "curls in a clutch late stunner"
	}
	if scorer.SHO >= 87 && rng.Float64() < 0.45 {
		return "whips an unstoppable finesse into the top corner"
	}
	if scorer.PAC >= 88 && rng.Float64() < 0.45 {
		return "blisters past the backline on the counter to finish"
	}
	flavors := []string{
		"fires a low driven strike inside the far post",
		"powers home a clinical first-time finish",
		"buries a pinpoint header into the bottom corner",
		"slots calmly past the rushing keeper",
	}
	return flavors[rng.IntN(len(flavors))]
}

// SimulateMatch validates both 11-player squads and runs a 90-minute match simulation
// with tactical dominance, red cards, momentum swings, 4-0 routs, and late comebacks.
func SimulateMatch(req SimulateRequest) (SimulateResponse, error) {
	if len(req.Home.Players) != 11 {
		return SimulateResponse{}, errors.New("home squad must contain exactly 11 players")
	}
	if len(req.Away.Players) != 11 {
		return SimulateResponse{}, errors.New("away squad must contain exactly 11 players")
	}

	var seed uint64
	if req.Seed != nil {
		seed = uint64(*req.Seed)
	} else {
		seed = uint64(time.Now().UnixNano())
	}
	rng := rand.New(rand.NewPCG(seed, seed^0x9e3779b97f4a7c15))

	homeR := computeTeamRatings(req.Home)
	awayR := computeTeamRatings(req.Away)

	hAtkMod, hMidMod, hDefMod := formationAttackBias(req.Home.Formation)
	aAtkMod, aMidMod, aDefMod := formationAttackBias(req.Away.Formation)

	homeMid := homeR.Midfield * hMidMod
	awayMid := awayR.Midfield * aMidMod

	midShare := homeMid / (homeMid + awayMid)
	possFloat := 50.0 + (midShare-0.5)*95.0 + (rng.Float64()*8.0 - 4.0)
	homePoss := int(math.Round(clamp(possFloat, 26.0, 74.0)))
	awayPoss := 100 - homePoss

	perfMap := make(map[string]*playerPerf, 22)
	initPerfs := func(team string, players []SquadPlayer) {
		for i, p := range players {
			key := fmt.Sprintf("%s:%d:%s", team, i, p.UserPlayerID)
			perfMap[key] = &playerPerf{
				team:       team,
				player:     p,
				matchScore: 6.2 + float64(p.Overall-70)*0.02,
			}
		}
	}
	initPerfs("HOME", req.Home.Players)
	initPerfs("AWAY", req.Away.Players)

	pickByWeight := func(team string, roleFilter func(SquadPlayer) float64) *playerPerf {
		var candidates []*playerPerf
		var weights []float64
		total := 0.0
		for _, pf := range perfMap {
			if pf.team != team {
				continue
			}
			w := roleFilter(pf.player)
			if w > 0 {
				candidates = append(candidates, pf)
				weights = append(weights, w)
				total += w
			}
		}
		if len(candidates) == 0 {
			return nil
		}
		roll := rng.Float64() * total
		acc := 0.0
		for i, w := range weights {
			acc += w
			if roll <= acc {
				return candidates[i]
			}
		}
		return candidates[len(candidates)-1]
	}

	pickScorer := func(team string) *playerPerf {
		return pickByWeight(team, func(p SquadPlayer) float64 {
			switch p.SlotRole {
			case PosFWD:
				return float64(p.SHO)*1.45 + float64(p.PAC)*0.45 + 22
			case PosMID:
				return float64(p.SHO)*0.75 + float64(p.PAS)*0.30 + 8
			case PosDEF:
				return float64(p.PHY)*0.22 + 2
			default:
				return 0.1
			}
		})
	}

	pickAssister := func(team string, scorerName string) *playerPerf {
		return pickByWeight(team, func(p SquadPlayer) float64 {
			if p.Name == scorerName {
				return 0
			}
			switch p.SlotRole {
			case PosMID:
				return float64(p.PAS)*1.55 + float64(p.DRI)*0.6
			case PosFWD:
				return float64(p.PAS)*0.9 + float64(p.DRI)*0.5
			case PosDEF:
				return float64(p.PAS)*0.5
			default:
				return 1
			}
		})
	}

	pickGK := func(team string) *playerPerf {
		return pickByWeight(team, func(p SquadPlayer) float64 {
			if p.SlotRole == PosGK {
				return 100
			}
			return 0.1
		})
	}

	pickCarded := func(team string) *playerPerf {
		return pickByWeight(team, func(p SquadPlayer) float64 {
			if p.SlotRole == PosDEF || p.SlotRole == PosMID {
				return float64(p.PHY) + 20
			}
			return 10
		})
	}

	// Match-day temperament injects authentic football drama:
	// blitz routs (~25%), dramatic comeback chaos (~22%), balanced chess match (~53%).
	scriptRoll := rng.Float64()
	isOpenBlitz := scriptRoll < 0.25
	isComebackScript := scriptRoll >= 0.25 && scriptRoll < 0.47

	homeForm := 0.90 + rng.Float64()*0.22
	awayForm := 0.90 + rng.Float64()*0.22
	if isOpenBlitz {
		if homeR.Overall >= awayR.Overall {
			homeForm += 0.14
		} else {
			awayForm += 0.14
		}
	}

	var homeScore, awayScore int
	var homeXG, awayXG float64
	var homeRed, awayRed bool
	var events []MatchEvent
	var nonGoalEvents []MatchEvent

	totalPhases := 18
	for phase := 0; phase < totalPhases; phase++ {
		minute := phase*5 + 2 + rng.IntN(4)
		if phase == totalPhases-1 {
			minute = 89 + rng.IntN(5) // 89'..90+3'
		}

		// Occasional red card between 22' and 64' shifts match balance dramatically.
		if !homeRed && !awayRed && minute >= 22 && minute <= 64 && rng.Float64() < 0.015 {
			redTeam := "AWAY"
			if rng.Float64() < 0.48 {
				redTeam = "HOME"
				homeRed = true
			} else {
				awayRed = true
			}
			culprit := pickCarded(redTeam)
			cName := "Defender"
			if culprit != nil {
				cName = culprit.player.ShortName
				culprit.matchScore -= 1.4
			}
			events = append(events, MatchEvent{
				Minute:      minute,
				Team:        redTeam,
				Type:        "CARD",
				PlayerName:  cName,
				Description: fmt.Sprintf("🟥 **%s** — **%s** sees straight RED for a reckless tackle!", formatMatchMinute(minute), cName),
			})
			continue
		}

		// Second-half trailing urgency + momentum swings.
		scoreDiff := homeScore - awayScore
		homeUrgency := 1.0
		awayUrgency := 1.0
		if minute >= 55 {
			if scoreDiff <= -2 {
				homeUrgency = 1.38
				if isComebackScript {
					homeUrgency = 1.62
				}
			} else if scoreDiff == -1 {
				homeUrgency = 1.20
			} else if scoreDiff >= 2 {
				awayUrgency = 1.38
				if isComebackScript {
					awayUrgency = 1.62
				}
			} else if scoreDiff == 1 {
				awayUrgency = 1.20
			}
		}

		chanceGate := 0.56
		if isOpenBlitz || isComebackScript {
			chanceGate = 0.64
		}
		if minute >= 60 && scoreDiff != 0 {
			chanceGate += 0.08
		}
		if rng.Float64() > chanceGate {
			continue
		}

		homeShareScore := float64(homePoss) * homeUrgency
		awayShareScore := float64(awayPoss) * awayUrgency
		if homeRed {
			homeShareScore *= 0.72
		}
		if awayRed {
			awayShareScore *= 0.72
		}

		attackTeam := "HOME"
		atkPow := homeR.Attack * hAtkMod * homeForm * homeUrgency
		defPow := awayR.Defense * aDefMod
		gkPow := awayR.Goalkeep
		if awayRed {
			defPow *= 0.80
		}
		if rng.Float64()*(homeShareScore+awayShareScore) >= homeShareScore {
			attackTeam = "AWAY"
			atkPow = awayR.Attack * aAtkMod * awayForm * awayUrgency
			defPow = homeR.Defense * hDefMod
			gkPow = homeR.Goalkeep
			if homeRed {
				defPow *= 0.80
			}
		}

		defendTeam := "AWAY"
		if attackTeam == "AWAY" {
			defendTeam = "HOME"
		}

		diff := (atkPow - 0.62*defPow - 0.38*gkPow) / 100.0
		baseXG := 0.17 + diff*0.58 + rng.Float64()*0.17
		if isOpenBlitz && ((attackTeam == "HOME" && homeR.Overall > awayR.Overall) || (attackTeam == "AWAY" && awayR.Overall > homeR.Overall)) {
			baseXG += 0.08
		}
		if isComebackScript && minute >= 58 && ((attackTeam == "HOME" && homeScore < awayScore) || (attackTeam == "AWAY" && awayScore < homeScore)) {
			baseXG += 0.14
		}
		chanceXG := clamp(baseXG, 0.05, 0.68)

		if attackTeam == "HOME" {
			homeXG += chanceXG
		} else {
			awayXG += chanceXG
		}

		scorer := pickScorer(attackTeam)
		assister := pickAssister(attackTeam, scorer.player.Name)
		gk := pickGK(defendTeam)

		roll := rng.Float64()
		if roll < chanceXG {
			if attackTeam == "HOME" {
				homeScore++
			} else {
				awayScore++
			}
			isEq := homeScore == awayScore
			isGoAhead := (attackTeam == "HOME" && homeScore-awayScore == 1) || (attackTeam == "AWAY" && awayScore-homeScore == 1)
			scorer.goals++
			scorer.matchScore += 1.25
			assistText := ""
			assistName := ""
			if assister != nil && rng.Float64() < 0.80 {
				assister.assists++
				assister.matchScore += 0.70
				assistName = assister.player.ShortName
				assistText = fmt.Sprintf(" (assist: %s)", assister.player.ShortName)
			}
			flavor := pickGoalFlavor(rng, scorer.player, minute, isEq, isGoAhead)
			events = append(events, MatchEvent{
				Minute:      minute,
				Team:        attackTeam,
				Type:        "GOAL",
				PlayerName:  scorer.player.ShortName,
				AssistName:  assistName,
				Description: fmt.Sprintf("⚽ **%s** — **%s** %s%s!", formatMatchMinute(minute), scorer.player.ShortName, flavor, assistText),
			})
		} else if roll < chanceXG+0.11 {
			nonGoalEvents = append(nonGoalEvents, MatchEvent{
				Minute:      minute,
				Team:        attackTeam,
				Type:        "WOODWORK",
				PlayerName:  scorer.player.ShortName,
				Description: fmt.Sprintf("🪵 **%s** — **%s** rattles the woodwork!", formatMatchMinute(minute), scorer.player.ShortName),
			})
		} else if gk != nil {
			gk.saves++
			gk.matchScore += 0.35
			nonGoalEvents = append(nonGoalEvents, MatchEvent{
				Minute:      minute,
				Team:        defendTeam,
				Type:        "SAVE",
				PlayerName:  gk.player.ShortName,
				Description: fmt.Sprintf("🧤 **%s** — Huge reflex save by **%s** to deny %s!", formatMatchMinute(minute), gk.player.ShortName, scorer.player.ShortName),
			})
		}
	}

	// Keep all goals & cards, plus up to 3 top saves/woodwork highlights so 3s live feed stays crisp.
	maxHighlights := 10 - len(events)
	if maxHighlights < 2 {
		maxHighlights = 2
	}
	if maxHighlights > 4 {
		maxHighlights = 4
	}
	for i := 0; i < len(nonGoalEvents) && i < maxHighlights; i++ {
		events = append(events, nonGoalEvents[i])
	}

	sort.Slice(events, func(i, j int) bool {
		return events[i].Minute < events[j].Minute
	})

	var best *playerPerf
	for _, pf := range perfMap {
		if (homeScore > awayScore && pf.team == "HOME") || (awayScore > homeScore && pf.team == "AWAY") {
			pf.matchScore += 0.35
		}
		if best == nil || pf.matchScore > best.matchScore {
			best = pf
		}
	}

	winner := "DRAW"
	if homeScore > awayScore {
		winner = "HOME"
	} else if awayScore > homeScore {
		winner = "AWAY"
	}

	return SimulateResponse{
		HomeScore:      homeScore,
		AwayScore:      awayScore,
		Winner:         winner,
		HomeXG:         round2(homeXG),
		AwayXG:         round2(awayXG),
		HomePossession: homePoss,
		AwayPossession: awayPoss,
		HomeRatings:    homeR,
		AwayRatings:    awayR,
		Motm: MotmSummary{
			Team:       best.team,
			PlayerName: best.player.ShortName,
			Rating:     round1(clamp(best.matchScore, 6.0, 10.0)),
			Goals:      best.goals,
			Assists:    best.assists,
		},
		Events: events,
	}, nil
}

func clamp(val, minVal, maxVal float64) float64 {
	if val < minVal {
		return minVal
	}
	if val > maxVal {
		return maxVal
	}
	return val
}

func round1(val float64) float64 {
	return math.Round(val*10) / 10
}

func round2(val float64) float64 {
	return math.Round(val*100) / 100
}
