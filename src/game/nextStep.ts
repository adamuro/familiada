import { finalSum, leader, nextQuestion, otherTeam, roundPot, roundWinner } from './rules.ts';
import type { Action, State } from './types.ts';

export interface NextStep {
  /** Co się teraz dzieje i co ma zrobić prowadzący. */
  hint: string;
  /** Przycisk „Dalej”; brak, gdy decyzja należy do prowadzącego. */
  label?: string;
  action?: Action;
}

/** Podpowiada kolejny krok gry, żeby przez większość wieczoru wystarczał Enter. */
export function nextStep(state: State): NextStep {
  const { game, settings } = state;
  const { round, final, teams } = game;

  const startRound = (hint: string): NextStep => {
    const question = nextQuestion(state);
    return question
      ? {
          hint,
          label: `Rozpocznij rundę ${game.roundsPlayed + 1}`,
          action: { type: 'round/start', questionId: question.id },
        }
      : { hint: 'Skończyły się nieużyte pytania. Dodaj nowe w zakładce Pytania albo wybierz któreś z listy obok.' };
  };

  if (game.screen === 'title') return startRound('Na tablicy jest ekran tytułowy.');

  if (game.screen === 'round' && round) {
    switch (round.phase) {
      case 'intro':
        return {
          hint: 'Zapowiedz rundę i wezwij po jednej osobie z drużyny.',
          label: 'Pokaż pytanie i tablicę',
          action: { type: 'round/open' },
        };
      case 'faceoff':
        return { hint: 'Pojedynek: odkryj trafione odpowiedzi, a potem wybierz drużynę, która gra dalej.' };
      case 'play':
      case 'steal': {
        const control = round.control!;
        const winner = roundWinner(round);
        if (winner) {
          const pot = roundPot(round);
          return {
            hint: round.steal === 'hit' ? 'Przejęcie udane!' : round.steal === 'miss' ? 'Przejęcie nieudane.' : 'Komplet odpowiedzi!',
            label: `Przyznaj ${pot} pkt: ${teams[winner].name}`,
            action: { type: 'round/award', team: winner },
          };
        }
        if (round.phase === 'steal') {
          return { hint: `Przejęcie: ${teams[otherTeam(control)].name}, jedna odpowiedź po naradzie.` };
        }
        const left = 3 - round.strikes;
        const chances = left === 1 ? 'została ostatnia szansa, przeciwnicy mogą się naradzać' : `szanse: ${left}`;
        return { hint: `Odpowiada drużyna ${teams[control].name}, ${chances}.` };
      }
      case 'done': {
        const hidden = round.answers.lastIndexOf('hidden');
        if (hidden >= 0) {
          return {
            hint: 'Pokaż, co jeszcze było na tablicy.',
            label: `Odkryj odpowiedź nr ${hidden + 1}`,
            action: { type: 'round/reveal', index: hidden },
          };
        }
        const first = leader(game);
        if (first && teams[first].score >= settings.target) {
          return {
            hint: `${teams[first].name}: ${teams[first].score} pkt, próg ${settings.target} przekroczony.`,
            label: 'Ogłoś zwycięzców',
            action: { type: 'winner' },
          };
        }
        return startRound('Koniec rundy.');
      }
    }
  }

  if (game.screen === 'winner') {
    const first = leader(game);
    if (!first) return startRound('Remis! Zagrajcie jeszcze jedną rundę.');
    return {
      hint: `Do finału przechodzi drużyna ${teams[first].name}. Wybierzcie dwie osoby, druga niech wyjdzie z pokoju.`,
      label: 'Rozpocznij finał',
      action: { type: 'final/start', team: first },
    };
  }

  if (game.screen === 'final' && final) {
    const who = final.player === 0 ? 'Pierwsza osoba' : 'Druga osoba';
    if (final.phase === 'answers') {
      return {
        hint: `${who}: przeczytaj pierwsze pytanie, puść zegar (spacja) i wpisuj odpowiedzi.`,
        label: 'Sprawdzamy odpowiedzi',
        action: { type: 'final/next' },
      };
    }
    const step = final.revealed[final.player];
    if (step < final.questions.length * 2) {
      const number = Math.floor(step / 2) + 1;
      return {
        hint: `${who}, pytanie ${number} z ${final.questions.length}.`,
        label: step % 2 === 0 ? `Pokaż odpowiedź ${number}` : 'Ankietowani powiedzieli…',
        action: { type: 'final/next' },
      };
    }
    const sum = finalSum(final);
    if (sum >= settings.finalTarget) {
      return { hint: `${sum} pkt, wygrana!`, label: 'Ekran końcowy', action: { type: 'final/next' } };
    }
    return final.player === 0
      ? {
          hint: `Na razie ${sum} pkt. Zakryj odpowiedzi, zanim wróci druga osoba.`,
          label: 'Zakryj i zawołaj drugą osobę',
          action: { type: 'final/next' },
        }
      : { hint: `Razem ${sum} pkt.`, label: 'Ekran końcowy', action: { type: 'final/next' } };
  }

  return { hint: 'Koniec gry. Żeby zagrać jeszcze raz, wybierz „Nowa gra” w ustawieniach.' };
}
