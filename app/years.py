"""Builds a fresh year from what you chose to carry over."""
import datetime

FIRST = 2027
LAST = 2099


def opens_on(year):
    """The day the year after `year` can be started."""
    return datetime.date(year, 12, 1)


def chosen(value):
    if not isinstance(value, list) or len(value) > 3000 or not all(isinstance(v, str) for v in value):
        raise ValueError("Invalid choices")
    return set(value)


def fresh(goal, key, period):
    copy = {"id": key, "scope": goal["scope"], "period": period, "category": goal["category"],
            "text": goal["text"], "done": False}
    for field in ("target", "unit", "rollup", "fund"):
        if field in goal:
            copy[field] = goal[field]
    return copy


def next_year(state, habit_names, goal_ids):
    habit_names, goal_ids = chosen(habit_names), chosen(goal_ids)
    year = state.get("year", FIRST)
    new = year + 1
    if new > LAST:
        raise ValueError("That is as far as Goalbook goes")

    # The latest month's version of each habit wins, so an edited target carries over.
    latest = {}
    for goal in state["goals"]:
        if goal["scope"] == "habit" and goal["text"] in habit_names:
            if goal["text"] not in latest or goal["period"] >= latest[goal["text"]]["period"]:
                latest[goal["text"]] = goal
    goals = [fresh(goal, "y%d-a%d" % (new, number), str(new)) for number, goal in
             enumerate(g for g in state["goals"] if g["scope"] == "annual" and not g["done"] and g["id"] in goal_ids)]
    december = (g for g in state["goals"]
                if g["scope"] == "month" and g["period"] == "12" and not g["done"] and g["id"] in goal_ids)
    for number, goal in enumerate(december):
        goals.append(fresh(goal, "y%d-d%d" % (new, number), "01"))
    for number, goal in enumerate(latest.values()):
        for month in range(1, 13):
            goals.append(fresh(goal, "y%d-h%d-%02d" % (new, number, month), "%02d" % month))
    if len(goals) > 9000:
        raise ValueError("That is too much to carry over")

    result = {"version": 1, "year": new, "goals": goals, "notes": {}, "finances": {}}
    # Opening balances are read live from this year, so December's last entry still counts.
    settings = {key: value for key, value in state.get("settings", {}).items() if key not in ("fundStart", "cashStart", "investedStart", "debtStart")}
    if settings:
        result["settings"] = settings
    if state.get("daily", {}).get("habits"):
        # Daily habits keep going into the new year, with a fresh log.
        result["daily"] = {"habits": state["daily"]["habits"], "days": {}}
    pet = state.get("pet")
    if pet:
        # The same companion, a year older: its meals so far keep it grown up.
        meals = pet.get("past", 0) + sum(day.get("fed", 0) for day in pet.get("days", {}).values())
        result["pet"] = {key: pet[key] for key in ("kind", "name", "adopted") if key in pet}
        result["pet"].update(past=min(meals, 1000000), days={})
    ahead = [e for e in state.get("events", []) if not e.get("done") and e["date"] >= "%d-01-01" % new]
    if ahead:
        result["events"] = ahead
    return result
