# Familiada

Teleturniej na domówkę: panel prowadzącego na laptopie, tablica flip-dot na telewizorze.

```bash
npm install   # tylko za pierwszym razem
npm run dev
```

- Panel prowadzącego: <http://localhost:1994/panel>
- Tablica: <http://localhost:1994/tablica>

W panelu kliknij **Otwórz tablicę**, przeciągnij nowe okno na telewizor i kliknij w nie raz. Włączy się pełny ekran i dźwięk (przeglądarka nie pozwala na dźwięk bez kliknięcia). Internet nie jest potrzebny.

## Przebieg gry

Dolny pasek panelu zawsze mówi, co teraz, a **Enter** robi następny krok.

1. **Pojedynek.** Po jednej osobie z drużyny. Odkryj trafioną odpowiedź i wybierz, kto gra dalej.
2. **Runda.** Trzy błędy i pytanie próbuje przejąć druga drużyna, jedną odpowiedzią.
3. **Punkty.** Rundy 1–3 liczą się pojedynczo, czwarta podwójnie, od piątej potrójnie. Od 300 punktów jest finał.
4. **Finał.** Pięć pytań, pierwsza osoba ma 15 sekund, druga 20 i nie może powtarzać odpowiedzi. Wygrywa 200 punktów.

Progi i czasy zmienisz w zakładce **Ustawienia**.

| Klawisz | Działanie |
| --- | --- |
| Enter | następny krok |
| 1–7 | odkryj odpowiedź |
| X | błąd |
| ← → | po pojedynku: grają czerwoni albo niebiescy |
| Spacja | start i stop zegara w finale |
| Ctrl Z | cofnij |

W finale wystarczy wpisać trzy pierwsze litery i Enter: „sza” zamieni się w „Szampan” razem z punktami.

## Pytania

Edytuj je w zakładce **Pytania** albo prosto w pliku `data/questions.json`; zmiany wchodzą od razu. Limit to 7 odpowiedzi na pytanie, po 19 znaków w rundach i 13 w finale. Finał bierze pierwszych pięć nieużytych pytań z listy.

## Własne dźwięki

Dźwięki są syntezowane. Żeby któryś podmienić, wrzuć do `sounds/` plik mp3, wav, ogg albo m4a o nazwie: `intro`, `round`, `correct`, `reveal`, `wrong`, `award`, `duplicate`, `tick`, `timeup`, `win`, `lose` lub `applause`.

## Kod

- `src/game/`: zasady gry, bez interfejsu; testy przez `npm test`
- `src/board/`: tablica, font 5×7 i dźwięki
- `src/panel/`: panel prowadzącego
- `server/gameServer.ts`: stan gry wpięty w serwer Vite; bieżąca gra zapisuje się w `data/game.json`
