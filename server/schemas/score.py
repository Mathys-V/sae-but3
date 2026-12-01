from pydantic import BaseModel


class ScoreEntry(BaseModel):
    rank: int
    pseudo: str
    score: int
    time_seconds: int | None = None
    is_current_user: bool = False


class PersonalBestEntry(BaseModel):
    rank: int | None = None
    pseudo: str
    score: int
    time_seconds: int | None = None
    in_top: bool = False


class LeaderboardResponse(BaseModel):
    game_id: str
    game_name: str | None = None
    ranking_mode: str = "score_desc"
    total_players: int = 0
    scores: list[ScoreEntry]
    personal_best: PersonalBestEntry | None = None


class PersonalGameSummaryItem(BaseModel):
    game_key: str
    game_id: int
    game_name: str
    ranking_mode: str
    rank: int | None = None
    total_players: int = 0
    best_score: int | None = None
    best_time_seconds: int | None = None
    played: bool = False
    last_played_ts: float | None = None


class PersonalSummaryResponse(BaseModel):
    records: dict[str, PersonalGameSummaryItem]