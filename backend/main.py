"""
Aryan AI Voice Studio — Optional Local Python FastAPI Inference Server
Author: Aryan Jan Baloch

Launch locally when running self-hosted RVC voice conversion models:
  cd backend
  pip install -r requirements.txt
  uvicorn main:app --host 127.0.0.1 --port 8000

Then set RVC_BACKEND_URL="http://127.0.0.1:8000" in the Node server environment.
"""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from rvc_engine import check_runtime_capabilities, list_installed_models

app = FastAPI(title="Aryan AI Voice Studio — Local AI Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class ConvertRequest(BaseModel):
    model_id: str = Field(..., description="Stem name of a licensed .pth model inside ./models")
    pitch_shift: float = Field(0.0, ge=-12.0, le=12.0)
    index_rate: float = Field(0.5, ge=0.0, le=1.0)
    audio_base64: str


@app.get("/health")
def health():
    return {"ok": True, **check_runtime_capabilities()}


@app.get("/models")
def models():
    return {"models": list_installed_models()}


@app.post("/convert")
def convert_voice(req: ConvertRequest):
    caps = check_runtime_capabilities()
    if not caps["torchInstalled"]:
        raise HTTPException(
            status_code=503,
            detail="PyTorch is not installed in this Python environment. Install torch, torchaudio, and RVC dependencies to enable neural voice conversion.",
        )

    installed = {m["id"]: m for m in caps["installedModels"]}
    if req.model_id not in installed:
        raise HTTPException(
            status_code=404,
            detail=f"Model '{req.model_id}' not found in {caps['modelDirectory']}. Place a licensed .pth checkpoint there first.",
        )

    # Wire your licensed RVC pipeline (e.g., rvc-python / Retrieval-based-Voice-Conversion) here.
    raise HTTPException(
        status_code=501,
        detail="Model located. Attach your preferred RVC inference runner (e.g. rvc-python VC pipeline) in backend/rvc_engine.py to synthesize output WAV.",
    )
