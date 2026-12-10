# ingest.py - reads your PDFs, cuts them into small pieces
# and saves the pieces in the "notes box" (ChromaDB)
from pathlib import Path

import chromadb
from pypdf import PdfReader

# The notes box, saved in a folder called notes_db
BACKEND_DIR = Path(__file__).resolve().parent
DOCS_DIR = BACKEND_DIR / "docs"
client = chromadb.PersistentClient(path=str(BACKEND_DIR / "notes_db"))
collection = client.get_or_create_collection("my_notes")

def cut_into_pieces(text, size=800, overlap=100):
    pieces = []
    start = 0
    while start < len(text):
        pieces.append(text[start:start + size])
        start = start + size - overlap
    return pieces
def add_pdf(path):
    path = Path(path)
    reader = PdfReader(path)
    ids = []
    documents = []
    metadatas = []
    for page_number, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        for i, piece in enumerate(cut_into_pieces(text)):
            if piece.strip():
                ids.append(f"{path.name}-page{page_number}-{i}")
                documents.append(piece)
                metadatas.append({"source": path.name, "page": page_number})

    batch_size = client.get_max_batch_size()
    for start in range(0, len(ids), batch_size):
        end = start + batch_size
        collection.upsert(
            ids=ids[start:end],
            documents=documents[start:end],
            metadatas=metadatas[start:end],
        )

    print(f"Added {path.name}: {len(ids)} pieces")
    return len(ids)


if __name__ == "__main__":
    for path in sorted(DOCS_DIR.iterdir()):
        if path.is_file() and path.suffix.lower() == ".pdf":
            add_pdf(path)
    print("Total pieces in the notes box:", collection.count())
