package main

// Position represents a footballer's primary line on the pitch.
type Position string

const (
	PosGK  Position = "GK"
	PosDEF Position = "DEF"
	PosMID Position = "MID"
	PosFWD Position = "FWD"
)

// Rarity represents a card's tier.
type Rarity string

const (
	RarityBronze  Rarity = "BRONZE"
	RaritySilver  Rarity = "SILVER"
	RarityGold    Rarity = "GOLD"
	RaritySpecial Rarity = "SPECIAL"
	RarityIcon    Rarity = "ICON"
)

// SquadPlayer represents one player placed into a specific tactical slot.
type SquadPlayer struct {
	UserPlayerID string   `json:"userPlayerId"`
	PlayerID     int      `json:"playerId"`
	Name         string   `json:"name"`
	ShortName    string   `json:"shortName"`
	Position     Position `json:"position"`
	SlotRole     Position `json:"slotRole"`
	ExactPos     string   `json:"exactPos"`
	Rarity       Rarity   `json:"rarity"`
	Club         string   `json:"club"`
	Nation       string   `json:"nation"`
	Overall      int      `json:"overall"`
	PAC          int      `json:"pac"`
	SHO          int      `json:"sho"`
	PAS          int      `json:"pas"`
	DRI          int      `json:"dri"`
	DEF          int      `json:"def"`
	PHY          int      `json:"phy"`
}

// SquadInput represents one user's 11-player Draft Squad.
type SquadInput struct {
	UserID    string        `json:"userId"`
	Username  string        `json:"username"`
	Formation string        `json:"formation"`
	Players   []SquadPlayer `json:"players"`
}

// SimulateRequest is the payload accepted by POST /simulate.
type SimulateRequest struct {
	Home SquadInput `json:"home"`
	Away SquadInput `json:"away"`
	Seed *int64     `json:"seed,omitempty"`
}

// TeamRatings summarizes the tactical strength of a squad.
type TeamRatings struct {
	Overall   float64 `json:"overall"`
	Attack    float64 `json:"attack"`
	Midfield  float64 `json:"midfield"`
	Defense   float64 `json:"defense"`
	Goalkeep  float64 `json:"goalkeeping"`
	Chemistry float64 `json:"chemistry"`
}

// MatchEvent represents a notable moment in the 90-minute simulation.
type MatchEvent struct {
	Minute      int    `json:"minute"`
	Team        string `json:"team"` // "HOME" or "AWAY"
	Type        string `json:"type"` // "GOAL", "SAVE", "WOODWORK", "CARD"
	PlayerName  string `json:"playerName"`
	AssistName  string `json:"assistName,omitempty"`
	Description string `json:"description"`
}

// MotmSummary identifies the Man of the Match.
type MotmSummary struct {
	Team       string  `json:"team"`
	PlayerName string  `json:"playerName"`
	Rating     float64 `json:"rating"`
	Goals      int     `json:"goals"`
	Assists    int     `json:"assists"`
}

// SimulateResponse is returned by POST /simulate.
type SimulateResponse struct {
	HomeScore      int          `json:"homeScore"`
	AwayScore      int          `json:"awayScore"`
	Winner         string       `json:"winner"` // "HOME", "AWAY", or "DRAW"
	HomeXG         float64      `json:"homeXG"`
	AwayXG         float64      `json:"awayXG"`
	HomePossession int          `json:"homePossession"`
	AwayPossession int          `json:"awayPossession"`
	HomeRatings    TeamRatings  `json:"homeRatings"`
	AwayRatings    TeamRatings  `json:"awayRatings"`
	Motm           MotmSummary  `json:"motm"`
	Events         []MatchEvent `json:"events"`
}
