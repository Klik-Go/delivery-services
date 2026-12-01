#!/usr/bin/env python3
"""Generate the KlikGo delivery-service UML use case diagram (SVG + PNG).

Source of truth for layout. Re-render with:

    python3 generate_usecase_diagram.py

Designed at 2400×1350 (16:9) and rasterised at 2× (4800px wide) for projection.
Use cases are taken from the Klik-Go/delivery-services repo (docs + app routes);
Pabili is marked optional because the feature flag is off by default.
"""

from __future__ import annotations

import math
import shutil
import subprocess
import textwrap
from dataclasses import dataclass, field
from pathlib import Path

OUT = Path(__file__).resolve().parent

# --- Brand ---------------------------------------------------------------
INK = "#0B1F33"
ACTION = "#1971C2"
TURMERIC = "#FFD43B"
CANVAS = "#F1F5F9"
WHITE = "#FFFFFF"
MUTED = "#5B6B7C"
HAIR = "#C5D0DC"
PANEL = "#F7F9FB"
ZONE_BG = "#F3F7FB"
PLATFORM_BG = "#F3F7FB"
OPTIONAL_FILL = "#FFE9A8"  # turmeric tint, still reads as yellow, easier on text

W, H = 2400, 1350
FONT = "Inter, 'Liberation Sans', 'Noto Sans', sans-serif"

# --- Geometry helpers ----------------------------------------------------


@dataclass
class Ellipse:
    id: str
    label: str
    x: float
    y: float
    rx: float = 116
    ry: float = 38
    kind: str = "normal"  # normal | optional
    badge: str = ""  # supporting system, drawn inside the ellipse
    sub: str = ""  # optional third line, smaller
    pkg: str | None = None
    col: int | None = None
    row: int | None = None


@dataclass
class Actor:
    id: str
    label: str
    x: float
    y: float
    kind: str = "person"  # person | system
    sub: str = ""


def xml_esc(s: str) -> str:
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def ellipse_border(cx, cy, rx, ry, x2, y2) -> tuple[float, float]:
    """Point on the ellipse boundary in the direction of (x2, y2)."""
    dx, dy = x2 - cx, y2 - cy
    if dx == 0 and dy == 0:
        return cx + rx, cy
    # scale so (dx/rx)^2 + (dy/ry)^2 == 1
    t = math.sqrt((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry))
    return cx + dx / t, cy + dy / t


def text_lines(label: str, x: float, y: float, size: float, fill: str, weight: str = "600",
               anchor: str = "middle", italic: bool = False, lh: float | None = None) -> str:
    parts = label.split("\n")
    lh = size * 1.22 if lh is None else lh
    n = len(parts)
    start = y - (n - 1) * lh / 2
    style = f"font-family:{FONT};font-size:{size}px;font-weight:{weight};fill:{fill}"
    if italic:
        style += ";font-style:italic"
    if anchor == "middle":
        style += ";text-anchor:middle"
    elif anchor == "end":
        style += ";text-anchor:end"
    else:
        style += ";text-anchor:start"
    style += ";dominant-baseline:middle"
    out = []
    for i, p in enumerate(parts):
        out.append(
            f'<text x="{x:.1f}" y="{start + i * lh:.1f}" style="{style}">{xml_esc(p)}</text>'
        )
    return "\n".join(out)


# --- Use case layout -----------------------------------------------------

# System box
SYS = dict(x=300, y=92, w=1800, h=1098)

# Access row (shared sign-in)
OTP = Ellipse(
    "otp",
    "Sign in with\nphone OTP",
    x=560,
    y=176,
    rx=126,
    ry=40,
    sub="Semaphore  ·  Supabase Auth",
)
STAFF = Ellipse(
    "staff",
    "Sign in as staff",
    x=1840,
    y=172,
    rx=128,
    ry=38,
    sub="email, password, authenticator",
)

# Packages
PKG = {
    "customer": dict(x=318, y=222, w=874, h=474, title="Customer app"),
    "merchant": dict(x=1208, y=222, w=874, h=474, title="Merchant console"),
    "rider": dict(x=318, y=712, w=874, h=460, title="Rider app"),
    "ops": dict(x=1208, y=712, w=874, h=460, title="Operations console"),
}


def grid(pkg_key: str, col: int, row: int, cols: int = 3, rows: int = 4) -> tuple[float, float]:
    p = PKG[pkg_key]
    header = 40
    # content box
    left, right = p["x"] + 16, p["x"] + p["w"] - 16
    top, bottom = p["y"] + header, p["y"] + p["h"] - 16
    cw = (right - left) / cols
    rh = (bottom - top) / rows
    return left + (col + 0.5) * cw, top + (row + 0.5) * rh


def uc(id, label, pkg, col, row, kind="normal", badge="", sub="", cols=3, rows=4, **kw):
    x, y = grid(pkg, col, row, cols, rows)
    return Ellipse(id, label, x, y, kind=kind, badge=badge, sub=sub, pkg=pkg, col=col, row=row, **kw)


# Customer — 3×4
C_INVITE = uc("c_invite", "Redeem invite code", "customer", 0, 0, sub="pilot gate")
C_BROWSE = uc("c_browse", "Browse and\nsearch stores", "customer", 1, 0)
C_PLACE = uc("c_place", "Place order", "customer", 2, 0)
C_ADDRESS = uc("c_address", "Set delivery\naddress", "customer", 0, 1)
C_REORDER = uc("c_reorder", "Reorder from\nhistory", "customer", 1, 1)
C_PAY = uc("c_pay", "Pay for order", "customer", 2, 1, sub="PayMongo or cash")
C_WAIT = uc("c_wait", "Join waitlist", "customer", 0, 2, sub="if outside a zone")
C_RATE = uc("c_rate", "Rate store\nand rider", "customer", 1, 2)
C_PABILI = uc(
    "c_pabili",
    "Place Pabili request",
    "customer",
    2,
    2,
    kind="optional",
    sub="Buy for me  ·  off by default",
)
C_APPLY = uc("c_apply_rider", "Apply to\nbecome a rider", "customer", 0, 3)
C_CANCEL = uc("c_cancel", "Cancel order", "customer", 1, 3, sub="until the store accepts")
C_TRACK = uc("c_track", "Track order live", "customer", 2, 3, sub="Supabase Realtime")
# Stagger the order cluster so «extend» from Pabili does not run through Pay:
# Place stays top-right; Pay sits slightly down-right; Pabili sits down-left of Place.
_place_x, _place_y = C_PLACE.x, C_PLACE.y
C_PAY.x, C_PAY.y, C_PAY.rx, C_PAY.ry = _place_x + 28, _place_y + 86, 102, 34
C_PABILI.x, C_PABILI.y, C_PABILI.rx, C_PABILI.ry = _place_x - 36, _place_y + 176, 112, 38
C_TRACK.y = C_TRACK.y + 8
# Give the Pabili «extend» path a clear gutter beside the middle column
for _uc in (C_BROWSE, C_REORDER, C_RATE, C_CANCEL):
    _uc.x -= 16
C_PAY.y += 6  # a little more air under Place order for the «include» label

# Merchant — 3×3 (rows stretch because rows=3)
M_APPLY = uc("m_apply", "Apply as a\npartner store", "merchant", 0, 0, cols=3, rows=3)
M_MENU = uc("m_menu", "Manage menu", "merchant", 1, 0, cols=3, rows=3)
M_IMPORT = uc("m_import", "Import menu\nfrom photo", "merchant", 2, 0, cols=3, rows=3, sub="Gemini")
M_HOURS = uc("m_hours", "Set hours and\nopen or close", "merchant", 0, 1, cols=3, rows=3)
M_ACCEPT = uc("m_accept", "Accept or\nreject order", "merchant", 1, 1, cols=3, rows=3)
M_READY = uc("m_ready", "Mark order ready", "merchant", 2, 1, cols=3, rows=3)
M_PAYOUT = uc("m_payout", "View payouts", "merchant", 0, 2, cols=3, rows=3)

# Rider
R_KYC = uc("r_kyc", "Submit KYC\ndocuments", "rider", 0, 0)
R_ONLINE = uc("r_online", "Go online", "rider", 1, 0)
R_ACCEPT = uc("r_accept", "Accept or\ndecline job", "rider", 2, 0)
R_PAYOUT = uc("r_payout", "View payouts", "rider", 0, 1)
R_FULFILL = uc("r_fulfill", "Fulfill delivery", "rider", 1, 1)
R_PICKUP = uc("r_pickup", "Confirm pickup", "rider", 2, 1)
R_PABILI = uc(
    "r_pabili",
    "Shop for Pabili items",
    "rider",
    0,
    2,
    kind="optional",
    sub="photograph the receipt",
)
R_LOC = uc("r_loc", "Update live\nlocation", "rider", 1, 2, sub="Supabase Realtime")
R_DELIVER = uc("r_deliver", "Confirm delivery", "rider", 2, 2, sub="PIN or photo proof")

# Operations — split: zone (left 2×3) and platform (right 2×4)
# Custom positions inside the ops package


def ops_pos(side: str, col: int, row: int, rows: int) -> tuple[float, float]:
    p = PKG["ops"]
    header = 36
    subhead = 22
    mid = p["x"] + p["w"] / 2
    if side == "zone":
        left, right = p["x"] + 10, mid - 14
    else:
        left, right = mid + 14, p["x"] + p["w"] - 10
    top, bottom = p["y"] + header + subhead, p["y"] + p["h"] - 12
    cols = 2
    cw = (right - left) / cols
    rh = (bottom - top) / rows
    return left + (col + 0.5) * cw, top + (row + 0.5) * rh


def ouc(id, label, side, col, row, rows, kind="normal", badge="", sub="", **kw):
    x, y = ops_pos(side, col, row, rows)
    # slightly narrower ellipses in the split columns
    pkg_side = "ops"
    return Ellipse(id, label, x, y, rx=108, ry=34, kind=kind, badge=badge, sub=sub,
                   pkg=pkg_side, col=col + (0 if side == "zone" else 2), row=row, **kw)


O_MONITOR = ouc("o_monitor", "Monitor live orders", "zone", 0, 0, 3, sub="Supabase Realtime")
O_ASSIGN = ouc("o_assign", "Assign or\nreassign rider", "zone", 1, 0, 3)
O_REFUND = ouc("o_refund", "Cancel or\nrefund order", "zone", 0, 1, 3, sub="PayMongo refunds")
O_KYC = ouc("o_kyc", "Review rider KYC", "zone", 1, 1, 3)
O_CASH = ouc("o_cash", "Record cash\nhand-in", "zone", 0, 2, 3)
O_TICKET = ouc("o_ticket", "Handle support\ntickets", "zone", 1, 2, 3)

A_ZONES = ouc(
    "a_zones",
    "Manage launch zones",
    "plat",
    0,
    0,
    4,
    sub="Makati · San Fernando · San Marcelino",
)
A_MERCH = ouc("a_merch", "Approve merchant\napplications", "plat", 1, 0, 4)
A_STAFF = ouc("a_staff", "Invite and\nmanage staff", "plat", 0, 1, 4)
A_PROMOS = ouc("a_promos", "Manage promos\nand invite codes", "plat", 1, 1, 4)
A_KPI = ouc("a_kpi", "Review KPIs and\nsystem health", "plat", 0, 2, 4)
A_SETTLE = ouc("a_settle", "Settle week\nand pay out", "plat", 1, 2, 4)
A_FLAGS = ouc("a_flags", "Configure\nfeature flags", "plat", 0, 3, 4, sub="including Pabili on/off")

USECASES = [
    OTP,
    STAFF,
    C_INVITE,
    C_BROWSE,
    C_PLACE,
    C_ADDRESS,
    C_REORDER,
    C_PAY,
    C_WAIT,
    C_RATE,
    C_PABILI,
    C_APPLY,
    C_CANCEL,
    C_TRACK,
    M_APPLY,
    M_MENU,
    M_IMPORT,
    M_HOURS,
    M_ACCEPT,
    M_READY,
    M_PAYOUT,
    R_KYC,
    R_ONLINE,
    R_ACCEPT,
    R_PAYOUT,
    R_FULFILL,
    R_PICKUP,
    R_PABILI,
    R_LOC,
    R_DELIVER,
    O_MONITOR,
    O_ASSIGN,
    O_REFUND,
    O_KYC,
    O_CASH,
    O_TICKET,
    A_ZONES,
    A_MERCH,
    A_STAFF,
    A_PROMOS,
    A_KPI,
    A_SETTLE,
    A_FLAGS,
]
UC_BY_ID = {u.id: u for u in USECASES}

# Actors
CUSTOMER = Actor("customer", "Customer", 150, 420)
RIDER = Actor("rider", "Rider", 150, 940)
MERCHANT = Actor("merchant", "Merchant", 2250, 420, sub="owner or staff")
COORD = Actor("coordinator", "Coordinator", 2250, 860, sub="one zone")
ADMIN = Actor("admin", "Admin", 2250, 1080, sub="every zone")

# External systems along the bottom
EXT_Y = 1248
EXT_W, EXT_H = 268, 70
EXT_GAP = 28
EXT_IDS = [
    ("paymongo", "PayMongo", "Online payments: GCash, Maya,\ncard and QR Ph; refunds"),
    ("semaphore", "Semaphore SMS", "OTP codes and order alerts"),
    ("supabase", "Supabase", "Auth, database and live\norder / rider updates"),
    ("gemini", "Gemini", "Reads a menu photo into\nan editable draft"),
]
ext_total = 4 * EXT_W + 3 * EXT_GAP
ext_x0 = (W - ext_total) / 2
EXTERNS = [
    Actor(i, name, ext_x0 + n * (EXT_W + EXT_GAP) + EXT_W / 2, EXT_Y, kind="system", sub=role)
    for n, (i, name, role) in enumerate(EXT_IDS)
]

# Associations: actor -> independently initiated use cases
# (included / extending use cases are reached through «include» / «extend»)
ASSOC = [
    ("customer", "otp"),
    ("customer", "c_invite"),
    ("customer", "c_address"),
    ("customer", "c_browse"),
    ("customer", "c_place"),
    ("customer", "c_reorder"),
    ("customer", "c_rate"),
    ("customer", "c_apply_rider"),
    ("customer", "c_cancel"),
    ("customer", "c_track"),
    ("rider", "otp"),
    ("rider", "r_kyc"),
    ("rider", "r_online"),
    ("rider", "r_accept"),
    ("rider", "r_fulfill"),
    ("rider", "r_payout"),
    ("merchant", "staff"),
    ("merchant", "m_apply"),
    ("merchant", "m_menu"),
    ("merchant", "m_hours"),
    ("merchant", "m_accept"),
    ("merchant", "m_ready"),
    ("merchant", "m_payout"),
    ("coordinator", "staff"),
    ("coordinator", "o_monitor"),
    ("coordinator", "o_assign"),
    ("coordinator", "o_refund"),
    ("coordinator", "o_kyc"),
    ("coordinator", "o_cash"),
    ("coordinator", "o_ticket"),
    ("admin", "staff"),
    ("admin", "a_zones"),
    ("admin", "a_merch"),
    ("admin", "a_staff"),
    ("admin", "a_promos"),
    ("admin", "a_kpi"),
    ("admin", "a_settle"),
    ("admin", "a_flags"),
    # Admin inherits Coordinator zone duties via generalisation (see diagram).
]

# «include»: arrow from base to included
INCLUDES = [
    ("c_place", "c_pay"),
    ("r_fulfill", "r_pickup"),
    ("r_fulfill", "r_deliver"),
    ("r_fulfill", "r_loc"),
]

# «extend»: arrow from extension to base
EXTENDS = [
    ("c_pabili", "c_place"),
    ("c_wait", "c_address"),
    ("m_import", "m_menu"),
    ("r_pabili", "r_fulfill"),
]

# External system associations (dashed, muted) — only short, routed ones
# We also badge the use cases, so these lines are optional visual support.
EXT_ASSOC = [
    ("paymongo", "c_pay"),
    ("paymongo", "o_refund"),
    ("semaphore", "otp"),
    ("supabase", "otp"),
    ("supabase", "c_track"),
    ("supabase", "r_loc"),
    ("supabase", "o_monitor"),
    ("gemini", "m_import"),
]

ACTORS = [CUSTOMER, RIDER, MERCHANT, COORD, ADMIN]
ACT_BY = {a.id: a for a in ACTORS}


# --- Drawing -------------------------------------------------------------

LOGO_SVG = """
<g id="logo" transform="translate({x},{y}) scale({s}) translate(-8,-8)">
  <g transform="translate(10 10)" stroke-linecap="round">
    <path d="M32 0 C57.2 -4, 84.3 -2.1, 158.12 0 C177.22 1.62, 187.02 8.54, 190.12 32 C191.41 61.96, 190.99 86.47, 190.12 154.53 C191.74 175.56, 177.27 185.13, 158.12 186.53 C129.69 183.06, 100.96 188.39, 32 186.53 C11.11 188.54, 3.55 173.46, 0 154.53 C1.34 109.18, 0.4 62.55, 0 32 C2.33 10.02, 13.43 -2.38, 32 0" fill="#228be6"/>
    <path d="M32 0 C66.81 -0.02, 99.38 0.37, 158.12 0 M32 0 C82.24 0.72, 129.89 -1.05, 158.12 0 M158.12 0 C181.28 -0.05, 188.29 8.92, 190.12 32 M158.12 0 C177.69 2.09, 190.86 9.69, 190.12 32 M190.12 32 C189.72 81.07, 188.4 128.9, 190.12 154.53 M190.12 32 C190.02 63.26, 190.44 95.34, 190.12 154.53 M190.12 154.53 C189.47 176.14, 180.34 187.54, 158.12 186.53 M190.12 154.53 C189.55 176.87, 178.54 185.54, 158.12 186.53 M158.12 186.53 C120.8 186.74, 88.74 186.4, 32 186.53 M158.12 186.53 C122.42 185.65, 88.14 184.61, 32 186.53 M32 186.53 C9.42 185.1, -0.65 176.56, 0 154.53 M32 186.53 C9.71 187.01, -1.05 177, 0 154.53 M0 154.53 C-1.37 117.3, 1.4 82.93, 0 32 M0 154.53 C-0.14 126.42, -0.24 98.31, 0 32 M0 32 C-0.64 12.61, 10.23 -0.37, 32 0 M0 32 C0.47 10.31, 8.84 -1.54, 32 0" fill="none" stroke="#228be6" stroke-width="2"/>
  </g>
  <path d="M56.48 135.17Q56.48 136.38 48.94 136.38L44.44 136.14Q40.43 135.82 40.43 135.01V81.16Q40.43 79.8 48.46 79.8Q56.48 79.8 56.48 81.16V101.71L66.27 81.16Q66.84 80.04 72.7 80.04Q83.37 80.04 83.93 81.88Q83.93 82.04 83.85 82.2L69.89 107.4L86.1 129.8Q86.1 129.96 84.57 131.16Q80.88 134.37 75.91 136.22Q74.38 136.78 72.86 136.78L70.93 136.62Q68.36 135.98 66.92 133.33L57.77 115.83H56.48Z M119.89 119.52 120.05 108.61Q120.05 107.48 122.38 107.12Q124.7 106.76 126.23 106.76L129.36 107Q132.41 107.48 132.41 108.69L132.09 133.81Q130.48 134.93 125.63 136.02Q120.77 137.1 114.51 137.1Q102.87 137.1 95.73 129.56Q88.59 122.01 88.59 107.4Q88.59 94.96 95.57 87.18Q102.55 79.39 114.91 79.39Q120.53 79.39 125.06 80.48Q129.6 81.56 131.28 83.41Q131.36 84.05 131.36 85.81Q131.36 87.58 130.16 90.83Q128.96 94.08 127.43 95.69Q125.91 97.29 125.22 97.29Q124.54 97.29 123.78 96.69Q123.02 96.09 120.77 95.41Q118.52 94.72 116.44 94.72Q111.46 94.72 108.37 97.93Q105.28 101.14 105.28 107.89Q105.28 114.63 108.45 118.12Q111.62 121.61 115.75 121.61Q119.89 121.61 119.89 119.52Z M143.12 131.56Q138.11 126.02 138.11 116.23Q138.11 106.44 143.12 100.9Q148.14 95.37 156.65 95.37Q165.15 95.37 170.13 100.9Q175.11 106.44 175.11 116.23Q175.11 126.02 170.13 131.56Q165.15 137.1 156.65 137.1Q148.14 137.1 143.12 131.56ZM156.69 108.77Q152.15 108.77 152.15 116.15Q152.15 123.54 156.69 123.54Q161.22 123.54 161.22 116.15Q161.22 108.77 156.69 108.77Z" fill="#ffd43b"/>
</g>
"""


def draw_person(a: Actor) -> str:
    x, y = a.x, a.y
    head_r = 13
    body = 28
    # figure sits above the label
    fy = y - 28
    parts = [
        f'<circle cx="{x}" cy="{fy - body/2 - head_r}" r="{head_r}" fill="none" stroke="{INK}" stroke-width="2.4"/>',
        f'<line x1="{x}" y1="{fy - body/2}" x2="{x}" y2="{fy + body/2}" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>',
        f'<line x1="{x - 18}" y1="{fy - 4}" x2="{x + 18}" y2="{fy - 4}" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>',
        f'<line x1="{x}" y1="{fy + body/2}" x2="{x - 14}" y2="{fy + body/2 + 22}" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>',
        f'<line x1="{x}" y1="{fy + body/2}" x2="{x + 14}" y2="{fy + body/2 + 22}" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>',
        text_lines(a.label, x, y + 28, 15, INK, "700"),
    ]
    if a.sub:
        parts.append(text_lines(a.sub, x, y + 46, 10.5, MUTED, "500"))
    return f'<g id="actor-{a.id}">\n' + "\n".join(parts) + "\n</g>"


def draw_system_actor(a: Actor) -> str:
    x, y = a.x, a.y
    w, h = EXT_W, EXT_H
    left, top = x - w / 2, y - h / 2
    parts = [
        f'<rect x="{left}" y="{top}" width="{w}" height="{h}" rx="8" fill="{WHITE}" stroke="{INK}" stroke-width="1.8"/>',
        f'<rect x="{left}" y="{top}" width="8" height="{h}" rx="0" fill="{ACTION}"/>',
        text_lines("«external system»", x + 4, y - 22, 9, MUTED, "500", italic=True),
        text_lines(a.label, x + 4, y - 6, 14.5, INK, "700"),
        text_lines(a.sub, x + 4, y + 16, 10, MUTED, "500"),
    ]
    return f'<g id="ext-{a.id}">\n' + "\n".join(parts) + "\n</g>"


def draw_usecase(u: Ellipse) -> str:
    fill = OPTIONAL_FILL if u.kind == "optional" else WHITE
    stroke = INK if u.kind == "optional" else ACTION
    dash = ' stroke-dasharray="5 3"' if u.kind == "optional" else ""
    sw = 2.0 if u.kind != "optional" else 1.8
    parts = [
        f'<ellipse cx="{u.x:.1f}" cy="{u.y:.1f}" rx="{u.rx}" ry="{u.ry}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{dash}/>',
    ]
    label_y = u.y
    extra_lines = 0
    if u.kind == "optional":
        extra_lines += 1
    if u.sub:
        extra_lines += 1
    # Vertical packing of «optional», title, and sub inside the ellipse
    if u.kind == "optional" and u.sub:
        parts.append(text_lines("«optional»", u.x, u.y - 16, 8.5, INK, "600", italic=True))
        parts.append(text_lines(u.label, u.x, u.y, 12, INK, "600"))
        parts.append(text_lines(u.sub, u.x, u.y + 15, 8.5, MUTED, "500"))
    elif u.kind == "optional":
        parts.append(text_lines("«optional»", u.x, u.y - 11, 8.5, INK, "600", italic=True))
        parts.append(text_lines(u.label, u.x, u.y + 6, 12.5, INK, "600"))
    elif u.sub:
        parts.append(text_lines(u.label, u.x, u.y - 7, 12.5, INK, "600"))
        parts.append(text_lines(u.sub, u.x, u.y + 11, 9, MUTED, "500"))
    else:
        parts.append(text_lines(u.label, u.x, label_y, 12.5, INK, "600"))
    return f'<g id="uc-{u.id}">\n' + "\n".join(parts) + "\n</g>"


def draw_package(p: dict, extra: str = "") -> str:
    x, y, w, h, title = p["x"], p["y"], p["w"], p["h"], p["title"]
    header_h = 28
    return "\n".join(
        [
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="{PANEL}" stroke="{INK}" stroke-width="1.4"/>',
            f'<rect x="{x}" y="{y}" width="{w}" height="{header_h}" rx="8" fill="{INK}"/>',
            f'<rect x="{x}" y="{y + header_h - 8}" width="{w}" height="8" fill="{INK}"/>',
            f'<rect x="{x}" y="{y}" width="8" height="{header_h}" fill="{TURMERIC}"/>',
            text_lines(title, x + 20, y + header_h / 2, 13.5, WHITE, "700", anchor="start"),
            extra,
        ]
    )


def open_arrow(x1, y1, x2, y2, color, dashed=True, width=1.5) -> str:
    """Line from (x1,y1) to (x2,y2) with an open arrowhead at (x2,y2)."""
    ang = math.atan2(y2 - y1, x2 - x1)
    ah = 9
    a1 = ang + math.radians(22)
    a2 = ang - math.radians(22)
    p1 = (x2 - ah * math.cos(a1), y2 - ah * math.sin(a1))
    p2 = (x2 - ah * math.cos(a2), y2 - ah * math.sin(a2))
    dash = ' stroke-dasharray="6 4"' if dashed else ""
    return (
        f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" '
        f'stroke="{color}" stroke-width="{width}" fill="none"{dash} stroke-linecap="round"/>'
        f'<polyline points="{p1[0]:.1f},{p1[1]:.1f} {x2:.1f},{y2:.1f} {p2[0]:.1f},{p2[1]:.1f}" '
        f'fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'
    )


def _closest_on_segment(px, py, x1, y1, x2, y2):
    dx, dy = x2 - x1, y2 - y1
    len2 = dx * dx + dy * dy
    if len2 == 0:
        return x1, y1
    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / len2))
    return x1 + t * dx, y1 + t * dy


def segment_hits_ellipse(x1, y1, x2, y2, e: Ellipse, pad: float = 5.0) -> bool:
    """True if the segment enters the inflated ellipse."""
    rx, ry = e.rx + pad, e.ry + pad
    if rx <= 0 or ry <= 0:
        return False
    # Work in a space where the ellipse is a unit circle
    sx1, sy1 = (x1 - e.x) / rx, (y1 - e.y) / ry
    sx2, sy2 = (x2 - e.x) / rx, (y2 - e.y) / ry
    cx, cy = _closest_on_segment(0, 0, sx1, sy1, sx2, sy2)
    return cx * cx + cy * cy < 1.0


def path_hits_any(points, ellipses, ignore_ids) -> bool:
    for i in range(len(points) - 1):
        x1, y1 = points[i]
        x2, y2 = points[i + 1]
        for e in ellipses:
            if e.id in ignore_ids:
                continue
            if segment_hits_ellipse(x1, y1, x2, y2, e, pad=10.0):
                return True
    return False


def polyline_path(points, color=INK, width=1.25, dashed=False, opacity=0.85) -> str:
    d = "M " + " L ".join(f"{x:.1f} {y:.1f}" for x, y in points)
    dash = ' stroke-dasharray="6 4"' if dashed else ""
    return (
        f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}" '
        f'stroke-linecap="round" stroke-linejoin="round" opacity="{opacity}"{dash}/>'
    )


def relation_arrow(src: Ellipse, dst: Ellipse, stereotype: str, others: list) -> str:
    """Dashed open arrow from src to dst, routed around any ellipse it would cross."""
    color = INK if src.kind == "optional" or dst.kind == "optional" else ACTION

    def attach(a: Ellipse, toward):
        return ellipse_border(a.x, a.y, a.rx, a.ry, toward[0], toward[1])

    # Candidate waypoint sets (in centre-to-centre space; we re-attach to borders)
    mid_x, mid_y = (src.x + dst.x) / 2, (src.y + dst.y) / 2
    # Side gutters just outside the two ellipses
    left = min(src.x - src.rx, dst.x - dst.rx) - 10
    right = max(src.x + src.rx, dst.x + dst.rx) + 10
    # Prefer a gutter that stays at least 14px away from any other ellipse
    def _gutter_clear(x, vertical=True):
        for e in others:
            if e.id in {src.id, dst.id}:
                continue
            if vertical and abs(x - e.x) < e.rx + 14 and not (e.y + e.ry < min(src.y, dst.y) - 8 or e.y - e.ry > max(src.y, dst.y) + 8):
                return False
        return True
    if not _gutter_clear(left):
        for trial in (left + 8, left + 16, left + 24, (src.x + dst.x) / 2 - max(src.rx, dst.rx) - 12):
            if _gutter_clear(trial):
                left = trial
                break
    candidates = [
        [ (src.x, src.y), (dst.x, dst.y) ],
        [ (src.x, src.y), (left, src.y), (left, dst.y), (dst.x, dst.y) ],
        [ (src.x, src.y), (right, src.y), (right, dst.y), (dst.x, dst.y) ],
        [ (src.x, src.y), (src.x, mid_y), (dst.x, mid_y), (dst.x, dst.y) ],
        [ (src.x, src.y), (left, mid_y), (dst.x, dst.y) ],
    ]
    chosen = None
    for raw in candidates:
        # Replace first/last with border points toward the next/prev
        pts = list(raw)
        pts[0] = attach(src, pts[1])
        pts[-1] = attach(dst, pts[-2])
        if not path_hits_any(pts, others, {src.id, dst.id}):
            chosen = pts
            break
    if chosen is None:
        x1, y1 = attach(src, (dst.x, dst.y))
        x2, y2 = attach(dst, (src.x, src.y))
        chosen = [(x1, y1), (x2, y2)]

    # Draw segments with an open arrow on the last one
    body = ""
    if len(chosen) > 2:
        body = polyline_path(chosen[:-1], color=color, width=1.5, dashed=True, opacity=1)
    x1, y1 = chosen[-2]
    x2, y2 = chosen[-1]
    body += open_arrow(x1, y1, x2, y2, color, dashed=True, width=1.5)

    # Label at the mid-point of the longest segment, offset to a clear side
    segs = list(zip(chosen, chosen[1:]))
    (a, b) = max(segs, key=lambda s: math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    dx, dy = b[0] - a[0], b[1] - a[1]
    length = math.hypot(dx, dy) or 1
    nx, ny = -dy / length, dx / length
    if ny > 0:
        nx, ny = -nx, -ny
    # Try a few offsets and pick one that doesn't land inside an ellipse
    lx, ly = mx + nx * 12, my + ny * 12
    for dist in (12, 16, -12, 20, -18):
        tx, ty = mx + nx * dist, my + ny * dist
        blocked = False
        for e in others + [src, dst]:
            if ((tx - e.x) / (e.rx + 8)) ** 2 + ((ty - e.y) / (e.ry + 8)) ** 2 < 1:
                blocked = True
                break
        if not blocked:
            lx, ly = tx, ty
            break
    label = f"«{stereotype}»"
    body += (
        f'<rect x="{lx - 28:.1f}" y="{ly - 7:.1f}" width="56" height="14" rx="2" fill="{WHITE}" fill-opacity="0.95"/>'
        + text_lines(label, lx, ly, 9, color, "600", italic=True)
    )
    return body


def actor_anchor(a: Actor, toward_x: float, toward_y: float) -> tuple[float, float]:
    """A point on the actor from which a line can leave."""
    if a.kind == "system":
        w, h = EXT_W, EXT_H
        tx = min(max(toward_x, a.x - w / 2 + 16), a.x + w / 2 - 16)
        return tx, a.y - h / 2
    side = 22 if toward_x > a.x else -22
    return a.x + side, a.y - 20


def _pkg_channels(pkg: dict, members: list):
    """Vertical and horizontal channel x/y values inside a package, in the gutters."""
    left, right = pkg["x"] + 8, pkg["x"] + pkg["w"] - 8
    header_y = pkg["y"] + 32
    # Cluster member x and y
    xs = sorted({round(u.x) for u in members})
    ys = sorted({round(u.y) for u in members})
    v = [left]
    for i, x in enumerate(xs):
        # left edge of this column
        rx = next((u.rx for u in members if round(u.x) == x), 110)
        if i == 0:
            v.append(x - rx - 8)
        else:
            prev = xs[i - 1]
            prx = next((u.rx for u in members if round(u.x) == prev), 110)
            v.append((prev + prx + x - rx) / 2)
    v.append(xs[-1] + next((u.rx for u in members if round(u.x) == xs[-1]), 110) + 8)
    v.append(right)
    # unique, sorted, inside the package
    vchan = sorted({round(c, 1) for c in v if left - 1 <= c <= right + 1})
    h = [header_y]
    for i, y in enumerate(ys):
        ry = next((u.ry for u in members if round(u.y) == y), 36)
        if i == 0:
            h.append(min(y - ry - 8, header_y + 6) if y - ry - 8 > header_y else header_y)
        else:
            prev = ys[i - 1]
            pry = next((u.ry for u in members if round(u.y) == prev), 36)
            h.append((prev + pry + y - ry) / 2)
    h.append(pkg["y"] + pkg["h"] - 10)
    hchan = sorted({round(c, 1) for c in h})
    return vchan, hchan


def route_association(a: Actor, u: Ellipse, all_ucs: list, spine_x: float) -> str:
    """Orthogonal actor–use-case path that does not cut through other ellipses."""
    ax, ay = actor_anchor(a, spine_x, u.y)
    from_left = a.x < SYS["x"]
    # Attach to the near side of the ellipse by default
    ux = u.x - u.rx if from_left else u.x + u.rx
    uy = u.y
    ignore = {u.id}

    def ok(pts):
        return not path_hits_any(pts, all_ucs, ignore)

    # Route 1: simple spine at the use-case's y (works when the UC is in the near column)
    simple = [(ax, ay), (spine_x, ay), (spine_x, uy), (ux, uy)]
    if ok(simple):
        return polyline_path(simple)

    # Route 2+: travel a header or row channel, then a column gutter, then onto the ellipse
    pkg = PKG.get(u.pkg) if u.pkg else None
    members = [e for e in all_ucs if e.pkg == u.pkg] if u.pkg else []
    channels = []
    if pkg and members:
        vchan, hchan = _pkg_channels(pkg, members)
        # Attach to top or near side depending on approach
        for hy in hchan:
            for vx in vchan:
                # actor → spine → header/row channel → column gutter → towards ellipse
                # Final attachment: top of ellipse if we arrive from a channel above,
                # side if we arrive level, bottom if from below.
                if hy < u.y - u.ry + 2:
                    end = (u.x, u.y - u.ry)
                    pts = [(ax, ay), (spine_x, ay), (spine_x, hy), (vx, hy), (vx, hy if vx == u.x else hy), (u.x, hy), end]
                    # tidy: spine → hy, across to vx, down/up to a y just above the ellipse, across to x, down
                    pts = [(ax, ay), (spine_x, ay), (spine_x, hy), (vx, hy), (vx, u.y - u.ry - 6 if hy < u.y else u.y), (u.x, u.y - u.ry)]
                    if hy > u.y:
                        pts = [(ax, ay), (spine_x, ay), (spine_x, hy), (vx, hy), (vx, u.y + u.ry + 6), (u.x, u.y + u.ry)]
                elif abs(hy - u.y) < 8:
                    end = (u.x - u.rx if from_left else u.x + u.rx, u.y)
                    pts = [(ax, ay), (spine_x, ay), (spine_x, u.y), (vx, u.y), end]
                else:
                    # channel below
                    pts = [(ax, ay), (spine_x, ay), (spine_x, hy), (vx, hy), (u.x, hy), (u.x, u.y + u.ry)]
                # Deduplicate consecutive points
                clean = []
                for pt in pts:
                    if not clean or (abs(clean[-1][0] - pt[0]) > 0.5 or abs(clean[-1][1] - pt[1]) > 0.5):
                        clean.append(pt)
                if ok(clean):
                    return polyline_path(clean)

    # Route 3: go along the system inner edge to a y-gutter, then straight in at that y
    # above or below the ellipse (top/bottom attach)
    for dy in (-u.ry - 12, u.ry + 12, -u.ry - 24, u.ry + 24):
        gy = u.y + dy
        end = (u.x, u.y - u.ry if dy < 0 else u.y + u.ry)
        pts = [(ax, ay), (spine_x, ay), (spine_x, gy), (u.x, gy), end]
        if ok(pts):
            return polyline_path(pts)

    # Last resort: simple path (may clip; better than dropping the association)
    return polyline_path(simple)


def build_svg() -> str:
    parts: list[str] = []
    parts.append(
        f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img"
     aria-label="KlikGo Delivery Service UML use case diagram">
<title>KlikGo Delivery Service — Use Case Diagram</title>
<desc>UML use case diagram for a live demo of the KlikGo delivery platform. Actors: Customer, Rider, Merchant, Coordinator, Admin, plus PayMongo, Semaphore SMS, Supabase and Gemini. Pabili is shown as optional and is off by default.</desc>
<rect width="{W}" height="{H}" fill="{CANVAS}"/>
'''
    )

    # Title bar
    parts.append(f'<rect x="0" y="0" width="{W}" height="78" fill="{INK}"/>')
    parts.append(f'<rect x="0" y="78" width="{W}" height="5" fill="{TURMERIC}"/>')
    # logo height ~58 → scale 58/190.53
    logo_s = 58 / 190.53
    parts.append(LOGO_SVG.format(x=28, y=10, s=f"{logo_s:.4f}"))
    parts.append(text_lines("KlikGo Delivery Service", 112, 30, 26, WHITE, "700", anchor="start"))
    parts.append(
        text_lines(
            "Use case diagram  ·  Live demo  ·  Pilot zones: Makati  ·  San Fernando  ·  San Marcelino",
            112,
            54,
            13,
            TURMERIC,
            "550",
            anchor="start",
        )
    )
    # Legend on the right of the title bar
    lx = 1688
    parts.append(
        text_lines("LEGEND", lx, 18, 9, "#9AB0C4", "700", anchor="start")
    )
    # association sample
    parts.append(f'<line x1="{lx}" y1="34" x2="{lx+36}" y2="34" stroke="{WHITE}" stroke-width="1.5"/>')
    parts.append(text_lines("association", lx + 42, 34, 10, WHITE, "500", anchor="start"))
    parts.append(
        f'<line x1="{lx+130}" y1="34" x2="{lx+166}" y2="34" stroke="#8EC0EA" stroke-width="1.5" stroke-dasharray="5 3"/>'
    )
    parts.append(
        text_lines("«include» / «extend»", lx + 172, 34, 10, WHITE, "500", anchor="start")
    )
    parts.append(
        f'<ellipse cx="{lx+12}" cy="56" rx="14" ry="8" fill="{OPTIONAL_FILL}" stroke="{INK}" stroke-width="1" stroke-dasharray="3 2"/>'
    )
    parts.append(
        text_lines("optional  ·  Pabili is off by default", lx + 32, 56, 10, WHITE, "500", anchor="start")
    )

    # System boundary
    sx, sy, sw, sh = SYS["x"], SYS["y"], SYS["w"], SYS["h"]
    parts.append(
        f'<rect x="{sx}" y="{sy}" width="{sw}" height="{sh}" rx="6" fill="{WHITE}" stroke="{INK}" stroke-width="2.2"/>'
    )
    # System name sitting on the top border
    parts.append(f'<rect x="{sx + sw/2 - 160}" y="{sy - 11}" width="320" height="22" rx="3" fill="{WHITE}"/>')
    parts.append(text_lines("KlikGo Delivery Service", sx + sw / 2, sy, 14, INK, "700"))

    # Packages
    parts.append(draw_package(PKG["customer"]))
    parts.append(draw_package(PKG["merchant"]))
    parts.append(draw_package(PKG["rider"]))

    # Ops package with two sub-columns
    mid = PKG["ops"]["x"] + PKG["ops"]["w"] / 2
    oy, oh = PKG["ops"]["y"], PKG["ops"]["h"]
    sub_extra = (
        f'<line x1="{mid}" y1="{oy + 28}" x2="{mid}" y2="{oy + oh - 8}" stroke="{HAIR}" stroke-width="1"/>'
        + text_lines(
            "Zone operations  ·  Coordinator &amp; Admin",
            PKG["ops"]["x"] + (mid - PKG["ops"]["x"]) / 2,
            oy + 42,
            10.5,
            MUTED,
            "600",
        )
        + text_lines(
            "Platform  ·  Admin only",
            mid + (PKG["ops"]["x"] + PKG["ops"]["w"] - mid) / 2,
            oy + 42,
            10.5,
            MUTED,
            "600",
        )
    )
    # text_lines already escapes — I used &amp; in the string which will be escaped again.
    # Fix: pass unescaped ampersand.
    sub_extra = (
        f'<line x1="{mid}" y1="{oy + 28}" x2="{mid}" y2="{oy + oh - 8}" stroke="{HAIR}" stroke-width="1"/>'
        + text_lines(
            "Zone operations  ·  Coordinator & Admin",
            PKG["ops"]["x"] + (mid - PKG["ops"]["x"]) / 2,
            oy + 42,
            10.5,
            MUTED,
            "600",
        )
        + text_lines(
            "Platform  ·  Admin only",
            mid + (PKG["ops"]["x"] + PKG["ops"]["w"] - mid) / 2,
            oy + 42,
            10.5,
            MUTED,
            "600",
        )
    )
    parts.append(draw_package(PKG["ops"], extra=sub_extra))

    # Association lines first (under ellipses and arrows).
    # Spines sit in the gutter just inside the system boundary, outside packages.
    left_spine = SYS["x"] + 10
    right_spine = SYS["x"] + SYS["w"] - 10

    def route_to_package(actor: Actor, pkg: dict, attach_y: float) -> str:
        from_left = actor.x < SYS["x"]
        spine = left_spine if from_left else right_spine
        ax, ay = actor_anchor(actor, spine, attach_y)
        px = pkg["x"] if from_left else pkg["x"] + pkg["w"]
        # Deduped orthogonal path actor → spine → attach height → package edge
        pts = [(ax, ay)]
        if abs(ay - attach_y) > 1:
            pts += [(spine, ay), (spine, attach_y), (px, attach_y)]
        else:
            pts += [(px, ay)]
        # A small port on the package so the trunk looks intentional
        port = (
            f'<circle cx="{px:.1f}" cy="{attach_y:.1f}" r="3.2" fill="{INK}"/>'
        )
        return polyline_path(pts, width=1.6, opacity=1) + port

    assoc_paths = ['<g id="associations" opacity="0.9">']
    # One trunk per surface: the package groups that actor's use cases.
    # Shared sign-in use cases keep a direct association.
    assoc_paths.append(route_to_package(CUSTOMER, PKG["customer"], PKG["customer"]["y"] + PKG["customer"]["h"] / 2))
    assoc_paths.append(route_to_package(RIDER, PKG["rider"], PKG["rider"]["y"] + PKG["rider"]["h"] / 2))
    assoc_paths.append(route_to_package(MERCHANT, PKG["merchant"], PKG["merchant"]["y"] + PKG["merchant"]["h"] / 2))
    # Coordinator attaches to the upper (zone) half; Admin to the lower (platform) half.
    ops = PKG["ops"]
    assoc_paths.append(route_to_package(COORD, ops, ops["y"] + ops["h"] * 0.38))
    assoc_paths.append(route_to_package(ADMIN, ops, ops["y"] + ops["h"] * 0.78))
    for actor_id, uc_id in [
        ("customer", "otp"),
        ("rider", "otp"),
        ("merchant", "staff"),
        ("coordinator", "staff"),
        ("admin", "staff"),
    ]:
        a = ACT_BY[actor_id]
        u = UC_BY_ID[uc_id]
        spine = left_spine if a.x < SYS["x"] else right_spine
        assoc_paths.append(route_association(a, u, USECASES, spine))
    assoc_paths.append("</g>")
    parts.append("\n".join(assoc_paths))

    # Include / extend arrows (above associations, below or above ellipses — after UCs looks better)
    # We'll add them after use cases so arrowheads stay visible.

    # Use cases
    parts.append('<g id="usecases">')
    for u in USECASES:
        parts.append(draw_usecase(u))
    parts.append("</g>")

    # Relations on top of ellipses
    rels = ['<g id="relations">']
    for base, included in INCLUDES:
        rels.append(relation_arrow(UC_BY_ID[base], UC_BY_ID[included], "include", USECASES))
    for extn, base in EXTENDS:
        rels.append(relation_arrow(UC_BY_ID[extn], UC_BY_ID[base], "extend", USECASES))
    rels.append("</g>")
    parts.append("\n".join(rels))

    # Person actors
    for a in ACTORS:
        parts.append(draw_person(a))

    # Generalisation: Admin ──▷ Coordinator (Admin inherits zone duties)
    # Arrow from Admin head up to Coordinator feet, hollow triangle
    ax, ay = ADMIN.x, ADMIN.y - 86
    cx, cy = COORD.x, COORD.y + 50
    # triangle at coordinator end
    tri_h, tri_w = 14, 12
    parts.append(
        f'<line x1="{ax}" y1="{ay}" x2="{cx}" y2="{cy + tri_h}" stroke="{INK}" stroke-width="1.6"/>'
        f'<polygon points="{cx},{cy} {cx - tri_w/2},{cy + tri_h} {cx + tri_w/2},{cy + tri_h}" '
        f'fill="{CANVAS}" stroke="{INK}" stroke-width="1.6"/>'
    )
    parts.append(text_lines("inherits\nzone duties", ax + 36, (ay + cy) / 2, 9.5, MUTED, "500"))

    # External systems
    parts.append(text_lines("Supporting systems", W / 2, EXT_Y - EXT_H / 2 - 14, 11, MUTED, "600"))
    for e in EXTERNS:
        parts.append(draw_system_actor(e))

    # Light dashed links from external systems to the nearest point on the system
    # bottom, then we rely on badges on the use cases rather than long interior lines.
    # Draw a short dashed line from each system up to the system boundary, with a
    # label listing the connected use cases — actually skip interior spaghetti.
    # Instead: a tiny caption under the system name already has badges on UCs.

    # Footer
    parts.append(f'<rect x="0" y="{H-48}" width="{W}" height="48" fill="{INK}"/>')
    parts.append(f'<rect x="0" y="{H-48}" width="{W}" height="4" fill="{TURMERIC}"/>')
    footer = (
        "Pabili (‘Buy for me’) is built but switched off by default.  ·  "
        "Admin inherits Coordinator duties and can act in every zone.  ·  "
        "Store staff share the order board; payouts and settings are for the owner.  ·  "
        "Customers and riders sign in with a phone code; staff use email, password and an authenticator app."
    )
    parts.append(text_lines(footer, W / 2, H - 24, 11, WHITE, "500"))

    parts.append("</svg>")
    return "\n".join(parts)


def write_puml() -> str:
    """Editable PlantUML companion covering the same actors and use cases."""
    return textwrap.dedent(
        r"""
        @startuml KlikGo Delivery Service — Use Case Diagram
        ' Editable source for the live-demo use case diagram.
        ' Render: java -jar plantuml.jar -tsvg use-case-diagram.puml
        ' The presentation PNG/SVG in this folder is laid out by generate_usecase_diagram.py
        ' so it stays legible on a 16:9 slide; this file is the canonical UML listing.

        skinparam backgroundColor #F1F5F9
        skinparam shadowing false
        skinparam defaultFontName Inter
        skinparam defaultFontSize 13
        skinparam linetype ortho
        skinparam roundCorner 8

        skinparam actor {
          BackgroundColor #0B1F33
          BorderColor #0B1F33
          FontColor #0B1F33
          FontStyle bold
        }
        skinparam usecase {
          BackgroundColor #FFFFFF
          BorderColor #1971C2
          FontColor #0B1F33
          BorderThickness 1.6
        }
        skinparam rectangle {
          BorderColor #0B1F33
          BackgroundColor #FFFFFF
          FontColor #0B1F33
          FontStyle bold
        }
        skinparam package {
          BackgroundColor #F7F9FB
          BorderColor #0B1F33
          FontColor #0B1F33
          FontStyle bold
        }
        skinparam arrow {
          Color #0B1F33
        }
        skinparam note {
          BackgroundColor #FFD43B
          BorderColor #0B1F33
          FontColor #0B1F33
        }

        title <color:#0B1F33><b>KlikGo Delivery Service</b></color>\nUse case diagram  ·  Live demo  ·  Pilot zones: Makati · San Fernando · San Marcelino

        left to right direction

        actor "Customer" as Customer
        actor "Rider" as Rider
        actor "Merchant\n(owner or staff)" as Merchant
        actor "Coordinator\n(one zone)" as Coordinator
        actor "Admin\n(every zone)" as Admin
        Admin --|> Coordinator : inherits\nzone duties

        actor "PayMongo" as PayMongo <<external system>>
        actor "Semaphore SMS" as Semaphore <<external system>>
        actor "Supabase" as Supabase <<external system>>
        actor "Gemini" as Gemini <<external system>>

        rectangle "KlikGo Delivery Service" {
          usecase "Sign in with phone OTP" as OTP
          usecase "Sign in as staff\n(email, password, authenticator)" as StaffLogin

          package "Customer app" {
            usecase "Redeem invite code" as CInvite
            usecase "Set delivery address" as CAddress
            usecase "Join waitlist" as CWait
            usecase "Browse and search stores" as CBrowse
            usecase "Place order" as CPlace
            usecase "Pay for order" as CPay
            usecase "Place Pabili request\n«optional, off by default»" as CPabili #FFD43B
            usecase "Track order live" as CTrack
            usecase "Cancel order" as CCancel
            usecase "Rate store and rider" as CRate
            usecase "Reorder from history" as CReorder
            usecase "Apply to become a rider" as CApply
          }

          package "Rider app" {
            usecase "Submit KYC documents" as RKyc
            usecase "Go online" as ROnline
            usecase "Accept or decline job" as RAccept
            usecase "Fulfill delivery" as RFulfill
            usecase "Confirm pickup" as RPickup
            usecase "Confirm delivery\n(PIN or photo proof)" as RDeliver
            usecase "Update live location" as RLoc
            usecase "Shop for Pabili items\n«optional, off by default»" as RPabili #FFD43B
            usecase "View payouts" as RPayout
          }

          package "Merchant console" {
            usecase "Apply as a partner store" as MApply
            usecase "Manage menu" as MMenu
            usecase "Import menu from photo" as MImport
            usecase "Set hours and open or close" as MHours
            usecase "Accept or reject order" as MAccept
            usecase "Mark order ready" as MReady
            usecase "View payouts" as MPayout
          }

          package "Operations console" {
            package "Zone operations" {
              usecase "Monitor live orders" as OMonitor
              usecase "Assign or reassign rider" as OAssign
              usecase "Cancel or refund order" as ORefund
              usecase "Review rider KYC" as OKyc
              usecase "Record cash hand-in" as OCash
              usecase "Handle support tickets" as OTicket
            }
            package "Platform (admin only)" {
              usecase "Manage launch zones\n(Makati, San Fernando, San Marcelino)" as AZones
              usecase "Approve merchant applications" as AMerch
              usecase "Invite and manage staff" as AStaff
              usecase "Manage promos and invite codes" as APromos
              usecase "Review KPIs and system health" as AKpi
              usecase "Settle week and pay out" as ASettle
              usecase "Configure feature flags" as AFlags
            }
          }
        }

        Customer -- OTP
        Customer -- CInvite
        Customer -- CAddress
        Customer -- CBrowse
        Customer -- CPlace
        Customer -- CReorder
        Customer -- CRate
        Customer -- CApply
        Customer -- CCancel
        Customer -- CTrack

        Rider -- OTP
        Rider -- RKyc
        Rider -- ROnline
        Rider -- RAccept
        Rider -- RFulfill
        Rider -- RPayout

        Merchant -- StaffLogin
        Merchant -- MApply
        Merchant -- MMenu
        Merchant -- MHours
        Merchant -- MAccept
        Merchant -- MReady
        Merchant -- MPayout

        Coordinator -- StaffLogin
        Coordinator -- OMonitor
        Coordinator -- OAssign
        Coordinator -- ORefund
        Coordinator -- OKyc
        Coordinator -- OCash
        Coordinator -- OTicket

        Admin -- StaffLogin
        Admin -- AZones
        Admin -- AMerch
        Admin -- AStaff
        Admin -- APromos
        Admin -- AKpi
        Admin -- ASettle
        Admin -- AFlags

        CPlace ..> CPay : «include»
        RFulfill ..> RPickup : «include»
        RFulfill ..> RDeliver : «include»
        RFulfill ..> RLoc : «include»

        CPabili ..> CPlace : «extend»
        CWait ..> CAddress : «extend»
        MImport ..> MMenu : «extend»
        RPabili ..> RFulfill : «extend»

        OTP ..> Semaphore : OTP + alerts
        OTP ..> Supabase : Auth
        CPay ..> PayMongo : GCash, Maya,\ncard, QR Ph
        ORefund ..> PayMongo : refunds
        CTrack ..> Supabase : Realtime
        RLoc ..> Supabase : Realtime
        OMonitor ..> Supabase : Realtime
        MImport ..> Gemini : menu photo

        note as N1
          Pabili (“Buy for me”) is built but
          switched off by default.
          Cash on delivery is always available;
          online pay uses PayMongo when enabled.
        end note

        @enduml
        """
    ).lstrip()


def main() -> None:
    svg = build_svg()
    svg_path = OUT / "use-case-diagram.svg"
    png_path = OUT / "use-case-diagram.png"
    puml_path = OUT / "use-case-diagram.puml"
    svg_path.write_text(svg, encoding="utf-8")
    puml_path.write_text(write_puml(), encoding="utf-8")
    print(f"Wrote {svg_path}")
    print(f"Wrote {puml_path}")

    rsvg = shutil.which("rsvg-convert")
    if not rsvg:
        raise SystemExit("rsvg-convert not found; install librsvg2-bin")
    # 2× of the 2400px design = 4800px wide, 16:9
    subprocess.run(
        [rsvg, "-w", "4800", "-d", "192", "-o", str(png_path), str(svg_path)],
        check=True,
    )
    print(f"Wrote {png_path}")


if __name__ == "__main__":
    main()
