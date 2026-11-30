# ADR 0003: Eingangsadapter im Modul, `src/main.ts` als App-Composition-Root

- Status: vorgeschlagen
- Datum: 2026-11-30
- Betrifft Regeln: CHV010, CHV024, CHV025 (RULES.md, Offener Punkt 3)

## Kontext

RULES.md v0 lässt offen, wo HTTP-Routen und andere Eingangsadapter liegen und wo die Module zu einer
Anwendung verdrahtet werden. Die Tornetz-Aufgabe des Benchmarks verlangt eine HTTP-Schnittstelle;
ohne Festlegung legt jeder Agent die Routen an einen anderen Ort, und genau diese Streuung soll
Chevron verhindern.

Beim Umsetzen von CHV024 zeigte sich eine zweite Lücke: Die Regel verlangt, dass jeder
Konstruktor-Parameter als Vertrag oder Domain-Typ typisiert ist. Für Adapter passt das nicht. Ein
Adapter hält technische Abhängigkeiten (Datenbank-Client, HTTP-Server, Startdaten), die keine
Verträge sind. Das Referenzmodul selbst verletzt die strenge Lesart: `InMemoryGateRepository` nimmt
`initialGates: readonly Gate[]`.

## Entscheidung

1. **Eingangsadapter liegen in `adapters/` ihres Moduls**, benannt nach CHV011 als
   `<technik>-<name>.adapter.ts`, z. B. `http-gate.adapter.ts` mit `class HttpGate`. Ein
   Eingangsadapter ruft nur Use-Case-Interfaces seines Moduls auf und bekommt sie über den
   Konstruktor. Er übersetzt Anfragen in `<UseCase>Input` und Results in Antworten; fachliche Logik
   enthält er nicht.
2. **`src/main.ts` ist der App-Composition-Root.** Er liegt außerhalb von `src/modules/`, importiert
   Module nur über ihre `index.ts`, ruft die `create<Modul>Module`-Funktionen auf, erzeugt
   Ausgangsadapter und Eingangsadapter und startet den Server. Auch für `src/main.ts` gilt CHV025:
   kein Import von `*.impl.ts`.
3. **CHV024 gilt für `*.impl.ts`, nicht für Adapter.** Adapter bekommen Abhängigkeiten ebenfalls über
   den Konstruktor, dürfen dort aber technische Typen nehmen. Implementierungen dürfen weiterhin nur
   Verträge und Domain-Typen injiziert bekommen und keine Klassen des Projekts mit `new` erzeugen;
   Klassen aus Bibliotheken und der Standardbibliothek (`Map`, `Error`) sind erlaubt.

## Konsequenzen

- Alles, was zu einem Modul gehört, liegt in seinem Ordner, auch seine HTTP-Routen. Ein Agent findet
  die Routen eines Moduls ohne Suche.
- Es gibt keinen weiteren Ordner unter `src/` außer `modules/` und `main.ts`. CHV010 bleibt ein
  einziger fester Aufbau.
- Bei vielen Modulen wächst `src/main.ts`. Das ist gewollt: Die Verdrahtung ist an einer Stelle
  sichtbar. Wird sie zu groß, ist das ein Anlass für ein eigenes ADR, nicht für Unterordner.
- Der Variante-D-Skill (`benchmark/variants/D/extra/CHEVRON.md`) beschreibt diese Festlegung bereits.

## Verworfene Alternativen

- **Eigener App-Ordner `src/app/`** mit Routen und Verdrahtung: trennt die Routen von ihrem Modul,
  braucht einen zweiten festen Aufbau neben CHV010 und eine eigene Import-Matrix.
- **Strenges CHV024 auch für Adapter**: hätte für jeden technischen Client einen Port nur zur
  Injektion verlangt. Das ist eine zweite Abstraktionsebene ohne Nutzen und widerspricht dem Kern des
  Dialekts.
