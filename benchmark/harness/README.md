# Lauf-Werkzeuge

Alles, um einen Lauf reproduzierbar zu fahren und auszuwerten. Die Agents laufen in einem sauberen
Container und sehen nur das Gerüst aus `task/scaffold/` plus den Prompt ihrer Variante. Kein
Chevron-Regelwerk, keine `CLAUDE.md`, keine Agent-Einstellungen des Nutzerkontos.

## Voraussetzungen

- Docker, Node.js 26 LTS (`node --version` ≥ 26.13), pnpm.
- `pnpm install` im Repository-Wurzelordner (für Tests und Metrik).
- `harness/.env` nach Vorlage `.env.example`, mit den Zugängen für den gewählten Auth-Modus (siehe
  unten).

## Schnellstart: Pilot nur mit Claude-Abo (A1, A2)

Docker muss laufen (unter Windows: Docker Desktop mit WSL-Integration). `harness/.env` braucht nur
`CLAUDE_CODE_OAUTH_TOKEN`. Alle Befehle im Repository-Wurzelordner:

```sh
git checkout main && git pull
pnpm install
docker build -t chevron-bench:latest benchmark/harness

# Eigener Ordner für den Pilot, damit Probeläufe nicht in die Auswertung geraten
export CHEVRON_RUNS=~/chevron-runs/pilot-a

# 2 Agents × 5 Wiederholungen = 10 Läufe in zufälliger Reihenfolge
node benchmark/harness/plan.ts 20261129 5 A A1,A2 > "$CHEVRON_RUNS.plan.txt"
CHEVRON_AUTH=subscription benchmark/harness/run-plan.sh "$CHEVRON_RUNS.plan.txt"

# Auswertung, wenn alle 10 Läufe fertig sind
node benchmark/harness/summarize.ts > pilot-summary.json
node benchmark/metric/src/cli.ts "$CHEVRON_RUNS"/A-* > pilot-distances.json
```

Stoppt `run-plan.sh` wegen eines Abo-Limits, nach dem Reset dieselben Zeilen `export …` und
`CHEVRON_AUTH=subscription benchmark/harness/run-plan.sh …` erneut ausführen. Fertige Läufe werden
übersprungen. Ein Lauf dauert höchstens 45 Minuten, der ganze Pilot also bis zu 7,5 Stunden reine
Laufzeit. Am besten in `tmux` starten, damit ein geschlossenes Terminal den Plan nicht abbricht.

## Pilot C und D (Claude-Abo, A1, A2)

Variante C bringt den Chevron-Prüfer mit. `pack-chevron.sh` packt ESLint-Plugin und CLI aus dem
aktuellen Commit nach `benchmark/variants/C/extra/.chevron/`; `run-one.sh` installiert sie im
Arbeitsordner und vermerkt den Commit in `meta.json` (`chevronToolsCommit`). Ohne gepackte Werkzeuge
startet kein C-Lauf. `evaluate.sh` prüft damit jeden Lauf jeder Variante und schreibt
`eval/chevron.json`; die Zusammenfassung zeigt die Befunde je Lauf und Variante.

```sh
git checkout main && git pull
pnpm install
docker build -t chevron-bench:latest benchmark/harness
benchmark/harness/pack-chevron.sh

export CHEVRON_RUNS=~/chevron-runs/pilot-cd

# 2 Varianten × 2 Agents × 5 Wiederholungen = 20 Läufe in zufälliger Reihenfolge
node benchmark/harness/plan.ts 20261201 5 C,D A1,A2 > "$CHEVRON_RUNS.plan.txt"
CHEVRON_AUTH=subscription benchmark/harness/run-plan.sh "$CHEVRON_RUNS.plan.txt"

node benchmark/harness/summarize.ts > pilot-cd-summary.json
node benchmark/metric/src/cli.ts "$CHEVRON_RUNS"/C-* > pilot-c-distances.json
node benchmark/metric/src/cli.ts "$CHEVRON_RUNS"/D-* > pilot-d-distances.json
```

## Auth-Modus: API-Key oder Abo

`CHEVRON_AUTH` wählt pro Aufruf, wie sich die Agent-CLI anmeldet. Die Variable wird beim Aufruf
gesetzt, nicht in `.env`. Pro Lauf gelangt genau ein Zugang in den Container, und der Modus steht in
`meta.json` (`auth`).

| Werkzeug    | `CHEVRON_AUTH=key` (Standard) | `CHEVRON_AUTH=subscription`                                      |
| ----------- | ----------------------------- | ---------------------------------------------------------------- |
| Claude Code | `ANTHROPIC_API_KEY`           | `CLAUDE_CODE_OAUTH_TOKEN` aus `claude setup-token` (Pro/Max)     |
| Codex CLI   | `CODEX_API_KEY`               | `auth.json` aus `codex login` in `CHEVRON_CODEX_HOME`            |
| Gemini CLI  | `GEMINI_API_KEY`              | nicht möglich, die Gemini CLI bedient seit 18.06.2026 keine Abos |

Codex mit ChatGPT-Abo einrichten (einmalig, auf dem Host):

```sh
mkdir -p ~/.chevron-codex && CODEX_HOME=~/.chevron-codex codex login
```

Der Ordner wird beschreibbar eingebunden, weil Codex die Tokens erneuert und `auth.json` neu
schreibt. Er muss für UID 1000 beschreibbar sein und wird wie ein Passwort behandelt.

Was ein Abo für die Messung bedeutet:

- Kosten sind nur geschätzt. Claude Code meldet `total_cost_usd` zu API-Listenpreisen, auch im Abo;
  abgerechnet wird pro Lauf nichts. Codex meldet keine Kosten. `tokens.json` trägt deshalb
  `costBasis` (`api` oder `list-price-estimate`), und `summarize.ts` führt die Werte getrennt:
  `apiCostUsd` für Key-Läufe, `listPriceEstimateUsd` für Abo-Läufe, je Variante mit eigenem Median.
  Die beiden nie addieren oder als Kostenvergleich lesen. Tokens werden in beiden Modi gleich gezählt.
- Abo-Limits (bei Claude 5-Stunden-Fenster und Wochenlimit) unterbrechen Pläne. `run-one.sh` setzt
  `limitHit`, wenn das Transkript einen Limit-Abbruch zeigt. `run-plan.sh` verschiebt einen solchen
  Lauf nach `_aborted/`, vermerkt ihn in `_aborted/log.txt` und hält an. Nach dem Reset denselben
  Befehl erneut starten; er setzt mit diesem Lauf fort. Die Pausen stehen damit im Lauflog.
- Innerhalb eines Pilots einen Modus pro Agent verwenden, damit Läufe eines Agents vergleichbar
  bleiben.
- Anthropic und OpenAI unterstützen ihre eigene CLI mit Abo-Login offiziell (`claude setup-token`,
  `codex login`). OpenAI empfiehlt für Automatisierung trotzdem den API-Key.

## Ablauf

```sh
docker build -t chevron-bench:latest benchmark/harness

# Probelauf (Pilot-Schritt 2): zwei Läufe mit A1
benchmark/harness/run-one.sh A A1 901 && benchmark/harness/evaluate.sh ~/chevron-runs/A-A1-r901

# derselbe Probelauf mit Claude-Abo statt API-Key
CHEVRON_AUTH=subscription benchmark/harness/run-one.sh A A1 902

# Pilot: 4 Agents × 5 Wiederholungen, zufällige Reihenfolge
node benchmark/harness/plan.ts 20261125 5 A A1,A2,A3,A4 > pilot-runs.txt
benchmark/harness/run-plan.sh pilot-runs.txt

# Auswertung
node benchmark/harness/summarize.ts > pilot-summary.json
node benchmark/metric/src/cli.ts ~/chevron-runs/A-* > pilot-distances.json
```

Läufe landen in `~/chevron-runs/<variante>-<agent>-r<n>/` (anpassbar mit `CHEVRON_RUNS`):

| Pfad                    | Inhalt                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `work/`                 | Arbeitsordner des Agents, als Git-Repo mit den Commits `scaffold` und `agent result` |
| `prompt.md`             | der übergebene Prompt                                                                |
| `logs/transcript.jsonl` | vollständiges Transkript (stream-json)                                               |
| `meta.json`             | Agent, Modell, Auth-Modus, Versionen, Start, Ende, Exit-Code, Timeout, Limit-Abbruch |
| `eval/`                 | `tsc`, versteckte Tests (`acceptance.json`), Chevron-Befunde, Tokens, Kosten         |

`node_modules/` steht in `work/.git/info/exclude` und landet in keinem der beiden Commits. Das Gerüst
selbst bekommt keine `.gitignore`, damit alle Varianten dasselbe Gerüst sehen und ein Agent den
Ausschluss nicht versehentlich aufhebt.

Ein bestehender Lauf wird nie überschrieben. Nur bei Infrastrukturfehlern darf ein Lauf gelöscht und
neu gefahren werden; das wird im Lauflog des Berichts vermerkt.

## Lieferkette

- Repo (pnpm): `minimumReleaseAge` 7 Tage, keine Install-Skripte von Abhängigkeiten
  (`strictDepBuilds`), Lockfile wird in der CI mit `--frozen-lockfile` geprüft.
- Arbeitsordner der Agents (npm): `.npmrc` im Gerüst mit `ignore-scripts=true` und `before=<Datum>`.
  npm löst damit nur Versionen auf, die vor dem Datum erschienen sind, auch für Pakete, die ein Agent
  nachinstalliert. Beim Einfrieren (v1.0) wird das Datum auf mindestens 7 Tage vor dem ersten Lauf
  gesetzt und danach nicht mehr geändert.
- Agent-CLIs im Image sind auf Versionen gepinnt, die beim Pinnen mindestens 7 Tage alt waren.

## Im Probelauf zu prüfen

- Gemini CLI: Greifen die Ausschlüsse der Web-Werkzeuge aus `gemini-settings.json`? Im Transkript
  darf kein `google_web_search` oder `web_fetch` auftauchen.
- `tokens.ts`: Stimmen die Tokenzahlen mit der Abrechnung des Anbieters überein? Das Format der
  Gemini-Statistik ist noch nicht gegen einen echten Lauf geprüft.
- Codex CLI (A5, Kandidat als Ersatz für A3/A4): Modell in `agents.json` setzen. Prüfen, ob
  `-c web_search=disabled` die Websuche abschaltet (kein `web_search`-Item im Transkript), ob
  `turn.completed` die erwarteten Tokenfelder trägt und ob die Token-Erneuerung im Container
  `auth.json` zurückschreibt.
- Limit-Erkennung: Wortlaut eines echten Limit-Abbruchs von Claude Code und Codex gegen das Muster in
  `run-one.sh` prüfen.
- Unter Linux muss der Arbeitsordner für den Container-Nutzer `node` (UID 1000) beschreibbar sein.
