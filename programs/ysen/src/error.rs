use anchor_lang::prelude::*;

#[error_code]
pub enum YsenError {
    #[msg("Arena settings are out of bounds")]
    BadArena,
    #[msg("Range must be ordered, at least 10 bps wide and within 5000 bps of the price")]
    BadRange,
    #[msg("Fee tier must be 5, 30 or 100 bps")]
    BadTier,
    #[msg("Not possible in the arena's current phase")]
    WrongPhase,
    #[msg("Every seat is taken")]
    Full,
    #[msg("This key already has a seat, or the session key is in use")]
    Duplicate,
    #[msg("No seat for this key")]
    NotSeated,
    #[msg("Only for free arenas")]
    FreeOnly,
    #[msg("Only for paid arenas")]
    PaidOnly,
    #[msg("Not enough players")]
    TooFewPlayers,
    #[msg("Only seated players can start until the lobby is 60 seconds old")]
    LobbyTooYoung,
    #[msg("A seat can rebalance once per round")]
    AlreadyRebalanced,
    #[msg("The round is still running")]
    NotOver,
    #[msg("Scenario is missing, too short or has invalid prices")]
    BadScenario,
    #[msg("Not an Ysen arena")]
    BadArenaAccount,
    #[msg("No finished round with this number")]
    NoSuchRound,
    #[msg("Account does not belong to the recorded player")]
    WrongPlayer,
}
