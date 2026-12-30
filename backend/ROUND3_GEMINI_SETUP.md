# Gemini SDK setup and verification

The backend uses Google's official `google-genai` Python SDK in `llm_adapter.py` and `ai_ml/judge.py`.

## Install

Use Python 3.12 for the tested release configuration. From this `backend/` directory, create/activate your virtual environment, then run:

```bash
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

`requirements.txt` intentionally constrains `google-genai` to `>=2.0,<3.0`. The release constraints pin the exact tested 2.x SDK and runtime dependency versions. Do not upgrade these without a compatibility review.

## Verify the SDK import

```bash
python -c "from google import genai; from google.genai import errors, types; import importlib.metadata as m; print('google-genai', m.version('google-genai')); print('Gemini SDK imports OK')"
```

If this command reports `ModuleNotFoundError: No module named 'google'`, the SDK has not been installed in the active Python environment. Check that the virtual environment is activated and that `python` and `pip` point to the same environment, then rerun the install command.

## Run the backend checks

From this `backend/` directory:

```bash
python -m pytest tests/ ai_ml/tests/ -v
python -m ai_ml.evaluation.evaluator
```

The evaluator is an offline deterministic safety/input evaluator; it does not prove live Gemini response quality. Live extraction additionally requires a valid `GEMINI_API_KEY` and a model enabled for that key.

## Railway

Set the Railway service root directory to `backend`. Build command:

```bash
pip install -r requirements.txt
```

Use the guarded start command in `Procfile`. Set `APP_ENV=production`, exact HTTPS `CORS_ORIGINS`, `GEMINI_API_KEY` and the explicitly verified `GEMINI_MODEL` in Railway Variables; never commit the key. See the [release runbook](../qa/RELEASE_READINESS.md).
