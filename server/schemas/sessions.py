from pydantic import BaseModel, Field


class CreateSessionRequest(BaseModel):
    game_id: int = Field(gt=0)
    max_players: int | None = Field(default=None, ge=2, le=4)


class JoinSessionRequest(BaseModel):
    invite_code: str = Field(min_length=1, max_length=25)
