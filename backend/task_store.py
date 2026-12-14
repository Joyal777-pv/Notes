from pathlib import Path

TASKS = Path(__file__).with_name("tasks.txt")


def list_tasks() -> str:
    """List all saved study tasks and their due dates."""
    try:
        tasks = TASKS.read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        tasks = ""
    return tasks or "No tasks saved yet."
