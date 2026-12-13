package main

import "math"

// positionFitMultiplier scores how naturally a player fits their assigned slot.
func positionFitMultiplier(natural, slot Position) float64 {
	if natural == slot {
		return 1.00
	}
	if natural == PosGK || slot == PosGK {
		return 0.62
	}
	if (natural == PosDEF && slot == PosMID) ||
		(natural == PosMID && slot == PosDEF) ||
		(natural == PosMID && slot == PosFWD) ||
		(natural == PosFWD && slot == PosMID) {
		return 0.91
	}
	return 0.80
}

// rarityEdge adds a small clutch factor for higher card tiers.
func rarityEdge(r Rarity) float64 {
	switch r {
	case RarityIcon:
		return 2.5
	case RaritySpecial:
		return 1.5
	case RarityGold:
		return 0.6
	case RaritySilver:
		return 0.2
	default:
		return 0.0
	}
}

// computeTeamRatings derives line strengths and chemistry from the 11 squad slots.
func computeTeamRatings(squad SquadInput) TeamRatings {
	var atkSum, midSum, defSum, gkSum, ovrSum, chemSum float64
	var atkCount, midCount, defCount, gkCount float64

	clubCounts := make(map[string]int)
	nationCounts := make(map[string]int)

	for _, p := range squad.Players {
		fit := positionFitMultiplier(p.Position, p.SlotRole)
		effOvr := (float64(p.Overall) + rarityEdge(p.Rarity)) * fit
		ovrSum += effOvr
		chemSum += fit * 92.0

		if p.Club != "" {
			clubCounts[p.Club]++
		}
		if p.Nation != "" {
			nationCounts[p.Nation]++
		}

		switch p.SlotRole {
		case PosFWD:
			score := (0.38*float64(p.SHO) + 0.27*float64(p.PAC) + 0.23*float64(p.DRI) + 0.12*float64(p.PAS)) * fit
			atkSum += score
			atkCount++
		case PosMID:
			score := (0.34*float64(p.PAS) + 0.26*float64(p.DRI) + 0.16*float64(p.SHO) + 0.14*float64(p.DEF) + 0.10*float64(p.PHY)) * fit
			midSum += score
			midCount++
		case PosDEF:
			score := (0.44*float64(p.DEF) + 0.28*float64(p.PHY) + 0.16*float64(p.PAC) + 0.12*float64(p.PAS)) * fit
			defSum += score
			defCount++
		case PosGK:
			score := (0.45*float64(p.Overall) + 0.30*float64(p.DEF) + 0.25*float64(p.PHY)) * fit
			gkSum += score
			gkCount++
		}
	}

	linkBonus := 0.0
	for _, c := range clubCounts {
		if c >= 2 {
			linkBonus += float64(c-1) * 1.5
		}
	}
	for _, n := range nationCounts {
		if n >= 2 {
			linkBonus += float64(n-1) * 1.2
		}
	}
	if linkBonus > 8.0 {
		linkBonus = 8.0
	}

	chemistry := math.Min(100.0, (chemSum/11.0)+linkBonus)
	chemFactor := 0.94 + (chemistry/100.0)*0.08

	safeAvg := func(sum, count, fallback float64) float64 {
		if count == 0 {
			return fallback
		}
		return round1((sum / count) * chemFactor)
	}

	return TeamRatings{
		Overall:   round1((ovrSum / 11.0) * chemFactor),
		Attack:    safeAvg(atkSum, atkCount, 55.0),
		Midfield:  safeAvg(midSum, midCount, 55.0),
		Defense:   safeAvg(defSum, defCount, 55.0),
		Goalkeep:  safeAvg(gkSum, gkCount, 50.0),
		Chemistry: round1(chemistry),
	}
}

// formationAttackBias gives a subtle tactical adjustment for formation shape.
func formationAttackBias(formation string) (atkMod, midMod, defMod float64) {
	switch formation {
	case "4-3-3":
		return 1.02, 1.00, 0.99
	case "3-5-2":
		return 1.01, 1.03, 0.97
	case "4-2-3-1":
		return 1.00, 1.02, 1.00
	default:
		return 1.00, 1.00, 1.01
	}
}
