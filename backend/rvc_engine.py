"""
Interchangeable RVC-compatible voice conversion adapter interface.
Place licensed .pth voice model weights inside ./models/ and configure RVC_MODEL_DIR.

NOTE: This module never fabricates or fakes neural conversion. If PyTorch/RVC
dependencies or model weights are missing, it reports exact setup requirements.
"""

from pathlib import Path
from typing import Dict, Any, List
import os

MODEL_DIR = Path(os.getenv("RVC_MODEL_DIR", "./models"))


def list_installed_models() -> List[Dict[str, str]]:
    if not MODEL_DIR.exists():
        return []
    models = []
    for pth in MODEL_DIR.glob("*.pth"):
        index_path = pth.with_suffix(".index")
        models.append({
            "id": pth.stem,
            "name": pth.stem.replace("_", " ").title(),
            "weightsPath": str(pth),
            "indexPath": str(index_path) if index_path.exists() else "",
        })
    return models


def check_runtime_capabilities() -> Dict[str, Any]:
    torch_available = False
    cuda_available = False
    try:
        import torch  # type: ignore
        torch_available = True
        cuda_available = bool(torch.cuda.is_available())
    except ImportError:
        pass

    return {
        "torchInstalled": torch_available,
        "cudaAvailable": cuda_available,
        "modelDirectory": str(MODEL_DIR.resolve()),
        "installedModels": list_installed_models(),
        "minimumRequirements": {
            "gpu": "NVIDIA CUDA GPU with 6GB+ VRAM recommended",
            "ram": "16 GB system RAM",
            "storage": "4-8 GB free disk space for HuBERT + RMVPE + voice weights",
        },
    }
