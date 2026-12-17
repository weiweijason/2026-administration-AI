"""公開 API 的資料模型（Pydantic）。欄位與 data/*.json 一一對應。"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel


class Booth(BaseModel):
    id: str
    side: Literal["left", "right"]
    x: float
    y: float
    w: float
    h: float
    board: Literal["left", "right"]


class Project(BaseModel):
    project_id: str
    report_number: str
    presentation_order: int
    booth_id: str
    group: Literal["A", "B"]
    organization: str
    short_name: str = ""
    project_name: str
    short_description: str = ""
    poster_url: str = ""
    final_date: str = ""
    start_time: str = ""
    end_time: str = ""
    session_name: str = ""
    venue: str = ""
    demo_url: str = ""


class GroupInfo(BaseModel):
    label: str
    name: str


class Exhibition(BaseModel):
    start_date: str
    end_date: str
    venue: str


class Final(BaseModel):
    date: str
    start_time: str
    end_time: str
    venue: str


class AgendaItem(BaseModel):
    start_time: str
    end_time: str
    title: str
    kind: Optional[str] = None
    group: Optional[str] = None
    session_name: Optional[str] = None


class Event(BaseModel):
    name: str
    subtitle: str = ""
    organizer: str = ""
    exhibition: Exhibition
    final: Final
    groups: dict[str, GroupInfo]
    booth_mapping_confirmed: bool = False
    agenda: list[AgendaItem] = []


# ---------------------------------------------------------------------------
# 管理後台
# ---------------------------------------------------------------------------
class LoginRequest(BaseModel):
    username: str
    password: str


class SwapRequest(BaseModel):
    project_a: str
    project_b: str
    # order：交換報告順序（同組）；booth：交換展架位置（可跨組）。
    kind: Literal["order", "booth"] = "order"
