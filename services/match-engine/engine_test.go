package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func makeTestSquad(userID, username string, baseRating int, posFit bool) SquadInput {
	roles := []Position{PosGK, PosDEF, PosDEF, PosDEF, PosDEF, PosMID, PosMID, PosMID, PosFWD, PosFWD, PosFWD}
	players := make([]SquadPlayer, 11)
	for i, role := range roles {
		natPos := role
		if !posFit && role == PosGK {
			natPos = PosFWD
		}
		players[i] = SquadPlayer{
			UserPlayerID: userID + "-card-" + string(rune('a'+i)),
			PlayerID:     i + 1,
			Name:         username + " Player",
			ShortName:    username + "_P" + string(rune('1'+i)),
			Position:     natPos,
			SlotRole:     role,
			ExactPos:     string(role),
			Rarity:       RarityGold,
			Club:         "Test FC",
			Nation:       "Testland",
			Overall:      baseRating,
			PAC:          baseRating,
			SHO:          baseRating,
			PAS:          baseRating,
			DRI:          baseRating,
			DEF:          baseRating,
			PHY:          baseRating,
		}
	}
	return SquadInput{
		UserID:    userID,
		Username:  username,
		Formation: "4-3-3",
		Players:   players,
	}
}

func TestSimulateMatchStrongerSquadAdvantage(t *testing.T) {
	strong := makeTestSquad("u1", "StrongFC", 90, true)
	weak := makeTestSquad("u2", "WeakFC", 68, true)

	strongWins := 0
	weakWins := 0
	for i := int64(1); i <= 200; i++ {
		seed := i
		res, err := SimulateMatch(SimulateRequest{Home: strong, Away: weak, Seed: &seed})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if res.HomePossession+res.AwayPossession != 100 {
			t.Fatalf("possession must sum to 100, got %d + %d", res.HomePossession, res.AwayPossession)
		}
		if res.Winner == "HOME" {
			strongWins++
		} else if res.Winner == "AWAY" {
			weakWins++
		}
	}

	if strongWins <= weakWins*2 {
		t.Fatalf("expected strong squad to dominate: strongWins=%d weakWins=%d", strongWins, weakWins)
	}
}

func TestOutOfPositionPenalty(t *testing.T) {
	inPos := makeTestSquad("u1", "Fit", 82, true)
	outPos := makeTestSquad("u2", "Unfit", 82, false)

	rIn := computeTeamRatings(inPos)
	rOut := computeTeamRatings(outPos)

	if rIn.Goalkeep <= rOut.Goalkeep {
		t.Fatalf("expected out-of-position GK penalty: in=%v out=%v", rIn.Goalkeep, rOut.Goalkeep)
	}
	if rIn.Chemistry <= rOut.Chemistry {
		t.Fatalf("expected lower chemistry for out-of-position GK: in=%v out=%v", rIn.Chemistry, rOut.Chemistry)
	}
}

func TestHTTPHandlers(t *testing.T) {
	reqHealth := httptest.NewRequest(http.MethodGet, "/health", nil)
	wHealth := httptest.NewRecorder()
	handleHealth(wHealth, reqHealth)
	if wHealth.Code != http.StatusOK {
		t.Fatalf("health expected 200, got %d", wHealth.Code)
	}

	seed := int64(42)
	payload := SimulateRequest{
		Home: makeTestSquad("u1", "HomeFC", 84, true),
		Away: makeTestSquad("u2", "AwayFC", 82, true),
		Seed: &seed,
	}
	body, _ := json.Marshal(payload)
	reqSim := httptest.NewRequest(http.MethodPost, "/simulate", bytes.NewReader(body))
	wSim := httptest.NewRecorder()
	handleSimulate(wSim, reqSim)
	if wSim.Code != http.StatusOK {
		t.Fatalf("simulate expected 200, got %d: %s", wSim.Code, wSim.Body.String())
	}

	var decoded SimulateResponse
	if err := json.Unmarshal(wSim.Body.Bytes(), &decoded); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if decoded.Motm.PlayerName == "" {
		t.Fatalf("expected non-empty MOTM")
	}

	// Reject invalid squad length.
	badPayload := payload
	badPayload.Home.Players = badPayload.Home.Players[:10]
	badBody, _ := json.Marshal(badPayload)
	reqBad := httptest.NewRequest(http.MethodPost, "/simulate", bytes.NewReader(badBody))
	wBad := httptest.NewRecorder()
	handleSimulate(wBad, reqBad)
	if wBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for 10-player squad, got %d", wBad.Code)
	}
}

func TestSimulateSpicyResultsAndComebacks(t *testing.T) {
	strong := makeTestSquad("u1", "StrongFC", 91, true)
	weak := makeTestSquad("u2", "WeakFC", 70, true)

	bigRouts := 0
	for i := int64(1); i <= 150; i++ {
		seed := i
		res, err := SimulateMatch(SimulateRequest{Home: strong, Away: weak, Seed: &seed})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if res.HomeScore-res.AwayScore >= 3 {
			bigRouts++
		}
	}
	if bigRouts == 0 {
		t.Fatalf("expected at least some 3+ goal batterings (e.g. 4-0) across 150 mismatched matches")
	}

	evenA := makeTestSquad("e1", "EvenA", 84, true)
	evenB := makeTestSquad("e2", "EvenB", 84, true)
	comebacks := 0
	for i := int64(1); i <= 250; i++ {
		seed := i + 1000
		res, err := SimulateMatch(SimulateRequest{Home: evenA, Away: evenB, Seed: &seed})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		// Track when a team trailed by 2+ goals mid-match yet won or drew.
		h, a := 0, 0
		hDown2, aDown2 := false, false
		for _, ev := range res.Events {
			if ev.Type != "GOAL" {
				continue
			}
			if ev.Team == "HOME" {
				h++
			} else {
				a++
			}
			if a-h >= 2 {
				hDown2 = true
			}
			if h-a >= 2 {
				aDown2 = true
			}
		}
		if (hDown2 && res.Winner == "HOME") || (aDown2 && res.Winner == "AWAY") {
			comebacks++
		}
	}
	if comebacks == 0 {
		t.Fatalf("expected at least 1 two-goal comeback across 250 even matches")
	}
}
