"""Path discovery and provenance metadata for NyaySathi Judicial Analytics."""

from dataclasses import dataclass
from pathlib import Path
import os


PIPELINE_VERSION = "1.1.0"

REPO_ROOT = Path(__file__).resolve().parents[2]
PARENT_DATA_ROOT = Path(os.getenv("NYAYSATHI_DATA_DIR", str(REPO_ROOT.parent)))


@dataclass(frozen=True)
class DatasetPaths:
    sentences_csv: Path = PARENT_DATA_ROOT / "Indian_Court_Sentences_500.csv"
    cleaned_sentences_csv: Path = PARENT_DATA_ROOT / "cleaned_sentences.csv"
    fir_ipc_csv: Path = PARENT_DATA_ROOT / "fir-ipc_dataset.csv"
    cases_json: Path = REPO_ROOT / "src" / "data" / "cases.json"
    penalties_json: Path = REPO_ROOT / "src" / "data" / "penalties.json"
    fir_ipc_json: Path = REPO_ROOT / "src" / "data" / "fir-ipc.json"
    deployment_config_json: Path = PARENT_DATA_ROOT / "deployment_config.json"
    ds_transcript_txt: Path = PARENT_DATA_ROOT / "NyaySathi_DS_Notebook_Review_Transcript.txt"
    v2_retrieval_dir: Path = REPO_ROOT / "backend" / "ml" / "case_retrieval" / "artifacts" / "v2"
    v2_outcome_dir: Path = REPO_ROOT / "backend" / "ml" / "outcome_prediction" / "artifacts" / "v2"
    public_output_json: Path = REPO_ROOT / "public" / "data" / "judicial-analytics.json"
    api_output_json: Path = REPO_ROOT / "api" / "_data" / "judicial-analytics.json"

