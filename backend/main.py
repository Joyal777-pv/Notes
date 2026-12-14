# main.py - our backend: the "waiter" between the screen and the AI
import os
from pathlib import Path
from shutil import copyfileobj
from tempfile import TemporaryDirectory
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from groq import Groq
from pypdf.errors import PyPdfError
from ingest import DOCS_DIR, add_pdf, collection

load_dotenv()                                  # read the .env file
ai = Groq(api_key=os.getenv("GROQ_API_KEY"))   # the AI brain
app = FastAPI()

# Allow our React page to talk to this backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

class Question(BaseModel):
    question: str

@app.get("/")
def home():
    return {"status": "running", "pieces": collection.count()}
@app.post("/ask")
def ask(q: Question):
    # 1. FIND the 4 pieces of your notes that match best
    results = collection.query(query_texts=[q.question], n_results=4)
    pieces = results["documents"][0]
    sources = results["metadatas"][0]

    # 2. ADD the pieces and the question into one message
    notes = "\n\n".join(pieces)
    prompt = f"""Answer like a friendly teacher. Use simple words and short sentences.
Base your answer only on the notes below. Give one short example that illustrates a point from the notes.
If the answer is not in the notes, say "Not found in your notes."

Notes:
{notes}

Question: {q.question}"""
    # 3. ANSWER: send it all to the AI on Groq
    reply = ai.chat.completions.create(
        model="openai/gpt-oss-120b",
        messages=[{"role": "user", "content": prompt}],
        temperature=0.2,
    )
    answer = reply.choices[0].message.content
    return {"answer": answer, "sources": sources}


@app.post("/upload")
def upload(file: UploadFile):
    name = Path(file.filename or "").name
    if Path(name).suffix.lower() != ".pdf":
        raise HTTPException(status_code=400, detail="Choose a PDF file.")

    DOCS_DIR.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=DOCS_DIR) as temp_dir:
        path = Path(temp_dir) / name
        with path.open("wb") as pdf:
            copyfileobj(file.file, pdf)
        try:
            count = add_pdf(path)
        except PyPdfError as exc:
            raise HTTPException(status_code=400, detail="Could not read this PDF. Check that it opens and is unlocked.") from exc

        if not count:
            raise HTTPException(status_code=422, detail="This PDF has no searchable text. Try a text-based PDF.")
        path.replace(DOCS_DIR / name)

    return {"message": f"Added {name} ({count} pieces). Ask me!", "pieces": collection.count()}
# ---------- DAY 3: the agent door ----------
from agent_langchain import ask_agent
from tools import make_quiz


@app.post("/quiz")
def quiz(q: Question):
    if not collection.count():
        return {"answer": "Upload a PDF first so I can make a quiz from your notes."}
    return {"answer": make_quiz(q.question)}


@app.post("/agent")
def agent(q: Question):
    answer, steps = ask_agent(q.question)
    return {"answer": answer, "steps": steps}
# ---------- DAY 3: the live voice door ----------
from voice import router as voice_router

app.include_router(voice_router)
