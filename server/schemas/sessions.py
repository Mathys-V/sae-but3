
from pydantic import BaseModel, Field


class CreateSessionRequest(BaseModel):
    max_players: int = Field(default=4, ge=2, le=4)


class JoinSessionRequest(BaseModel):
    invite_code: str = Field(min_length=1, max_length=25)


class SelectSessionGameRequest(BaseModel):
    game_id: int = Field(gt=0)


class StartSessionRequest(BaseModel):
    demo_solo: bool = False
