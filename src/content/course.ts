import type { RoadmapTopic, Unit } from './types';

export const PERSONS = ['io', 'tu', 'lui/lei', 'noi', 'voi', 'loro'] as const;

/**
 * Materiał autorski na tygodnie 1–3. Kolejne tematy z ROADMAP
 * generuje AI w tym samym formacie, z uwzględnieniem znanego słownictwa.
 */
export const UNITS: Unit[] = [
  {
    id: 'u01',
    week: 1,
    level: 'A1',
    title: 'Saluti e pronuncia',
    sub: 'Powitania, przedstawianie się i zasady wymowy',
    noteIsHtml: true,
    note: `
<p><b>c / g przed e, i</b> czytamy „cz” / „dż”: <i>ciao</i> [czao], <i>cena</i> [czena], <i>gelato</i> [dżelato]. To nie hiszpańskie θ ani j.</p>
<p><b>ch / gh przed e, i</b> to „k” / „g”: <i>chiave</i> [kiawe], <i>spaghetti</i>. Działa jak hiszpańskie <i>qui / gui</i>.</p>
<p><b>gn</b> = hiszpańskie ñ: <i>bagno</i>. <b>gli</b> ≈ „lji”: <i>figlio</i>. <b>sc + e/i</b> = „sz”: <i>uscire</i>, <i>scienza</i>.</p>
<p><b>z</b> to „c” albo „dz”: <i>pizza</i> [pitca], <i>zero</i> [dzero].</p>
<p><b>Podwójne spółgłoski</b> wymawiaj wyraźnie dłużej, bo zmieniają znaczenie: <i>pala</i> (łopata) – <i>palla</i> (piłka), <i>caro</i> – <i>carro</i>.</p>
<p>Akcent pada zwykle na przedostatnią sylabę. Akcent graficzny piszemy tylko na końcu wyrazu: <i>città, perché, può</i>.</p>
<p><b>Formalnie</b> (<i>Lei</i>, jak <i>usted</i>): <i>scusi, può…?</i> · <b>nieformalnie</b> (<i>tu</i>): <i>scusa, puoi…?</i></p>`,
    items: [
      ['ciao', 'cześć (na powitanie i pożegnanie)', 'hola / chao', 'Ciao, come stai?', 'Cześć, jak się masz?'],
      ['buongiorno', 'dzień dobry', 'buenos días', 'Buongiorno, signora!', 'Dzień dobry pani!'],
      ['buonasera', 'dobry wieczór', 'buenas tardes', 'Buonasera a tutti.', 'Dobry wieczór wszystkim.'],
      ['arrivederci', 'do widzenia', 'adiós', 'Grazie e arrivederci!', 'Dziękuję i do widzenia!'],
      ['a presto', 'do zobaczenia wkrótce', 'hasta pronto', 'Ci vediamo, a presto!', 'Widzimy się, do zobaczenia!'],
      ['a domani', 'do jutra', 'hasta mañana', 'Va bene, a domani!', 'Dobrze, do jutra!'],
      ['grazie', 'dziękuję', 'gracias', 'Grazie mille!', 'Dziękuję bardzo!'],
      ['prego', 'proszę (w odpowiedzi na dziękuję)', 'de nada', 'Grazie! Prego.', 'Dziękuję! Proszę.'],
      ['per favore', 'proszę (prośba)', 'por favor', 'Un caffè, per favore.', 'Kawę poproszę.'],
      ['scusi', 'przepraszam (formalnie)', 'disculpe', 'Scusi, dov’è la stazione?', 'Przepraszam, gdzie jest dworzec?'],
      ['mi chiamo', 'nazywam się', 'me llamo', 'Mi chiamo Antoni.', 'Nazywam się Antoni.'],
      ['come ti chiami?', 'jak masz na imię?', '¿cómo te llamas?', 'Ciao, come ti chiami?', 'Cześć, jak masz na imię?'],
      ['piacere', 'miło mi', 'encantado', 'Piacere, io sono Marco.', 'Miło mi, jestem Marco.'],
      ['come stai?', 'jak się masz?', '¿cómo estás?', 'Ciao Giulia, come stai?', 'Cześć Giulio, jak się masz?'],
      ['sto bene', 'czuję się dobrze', 'estoy bien', 'Sto bene, grazie. E tu?', 'Dobrze, dziękuję. A ty?'],
      ['sono polacco', 'jestem Polakiem', 'soy polaco', 'Sono polacco, di Lublino.', 'Jestem Polakiem, z Lublina.'],
      ['di dove sei?', 'skąd jesteś?', '¿de dónde eres?', 'Di dove sei? Sono di Roma.', 'Skąd jesteś? Jestem z Rzymu.'],
      ['abito a Varsavia', 'mieszkam w Warszawie', 'vivo en Varsovia', 'Adesso abito a Varsavia.', 'Teraz mieszkam w Warszawie.'],
      ['non capisco', 'nie rozumiem', 'no entiendo', 'Scusi, non capisco.', 'Przepraszam, nie rozumiem.'],
      ['può ripetere?', 'może pan/pani powtórzyć?', '¿puede repetir?', 'Può ripetere, per favore?', 'Może pan powtórzyć?'],
      ['più piano', 'wolniej', 'más despacio', 'Può parlare più piano?', 'Może pan mówić wolniej?'],
      ['parlo un po’ d’italiano', 'mówię trochę po włosku', 'hablo un poco de italiano', 'Parlo un po’ d’italiano e spagnolo.', 'Mówię trochę po włosku i po hiszpańsku.'],
      ['va bene', 'w porządku, dobrze', 'vale / está bien', 'Alle otto? Va bene.', 'O ósmej? W porządku.'],
      ['sì', 'tak', 'sí'],
      ['allora', 'więc, no to', 'entonces', 'Allora, cosa facciamo?', 'No to co robimy?'],
    ],
  },
  {
    id: 'u02',
    week: 1,
    level: 'A1',
    title: 'Il ponte: dallo spagnolo all’italiano',
    sub: 'Reguły, które z hiszpańskiego słowa robią włoskie',
    noteIsHtml: true,
    note: `
<p>Masz hiszpański, więc setki słów możesz „przeliczyć” na włoskie. Najczęstsze reguły:</p>
<p><b>-ción → -zione</b>: nación → <i>nazione</i>, lección → <i>lezione</i></p>
<p><b>-dad → -tà</b>: ciudad → <i>città</i>, verdad → <i>verità</i></p>
<p><b>-ble → -bile</b>: posible → <i>possibile</i></p>
<p><b>ue → o / uo</b>: puerta → <i>porta</i>, nuevo → <i>nuovo</i> · <b>ie → e</b>: tiempo → <i>tempo</i></p>
<p><b>pl- / fl- / cl- → pi- / fi- / chi-</b>: plaza → <i>piazza</i>, flor → <i>fiore</i>. Hiszpańskie <b>ll-</b> z tego samego źródła: llave → <i>chiave</i>, lleno → <i>pieno</i></p>
<p><b>ch / ct → tt</b>: noche → <i>notte</i>, leche → <i>latte</i>, doctor → <i>dottore</i></p>
<p><b>j → gli</b>: hijo → <i>figlio</i></p>
<p>Reguły to skróty, nie prawa natury. Gdy słowo nie pasuje, zapamiętaj je osobno.</p>`,
    bridge: [
      ['nación', 'nazione', 'naród', '-ción → -zione'],
      ['estación', 'stazione', 'stacja, dworzec', '-ción → -zione'],
      ['información', 'informazione', 'informacja', '-ción → -zione'],
      ['lección', 'lezione', 'lekcja', '-ción → -zione'],
      ['ciudad', 'città', 'miasto', '-dad → -tà'],
      ['universidad', 'università', 'uniwersytet', '-dad → -tà'],
      ['libertad', 'libertà', 'wolność', '-dad → -tà'],
      ['verdad', 'verità', 'prawda', '-dad → -tà'],
      ['posible', 'possibile', 'możliwy', '-ble → -bile'],
      ['imposible', 'impossibile', 'niemożliwy', '-ble → -bile'],
      ['puerta', 'porta', 'drzwi', 'ue → o'],
      ['fuerte', 'forte', 'silny', 'ue → o'],
      ['nuevo', 'nuovo', 'nowy', 'ue → uo'],
      ['bueno', 'buono', 'dobry', 'ue → uo'],
      ['fuego', 'fuoco', 'ogień', 'ue → uo'],
      ['tiempo', 'tempo', 'czas, pogoda', 'ie → e'],
      ['siete', 'sette', 'siedem', 'ie → e (+ tt)'],
      ['diente', 'dente', 'ząb', 'ie → e'],
      ['plaza', 'piazza', 'plac', 'pl → pi'],
      ['lleno', 'pieno', 'pełny', 'll → pi'],
      ['llave', 'chiave', 'klucz', 'll → chi'],
      ['llamar', 'chiamare', 'wołać, dzwonić', 'll → chi'],
      ['flor', 'fiore', 'kwiat', 'fl → fi'],
      ['noche', 'notte', 'noc', 'ch → tt'],
      ['leche', 'latte', 'mleko', 'ch → tt'],
      ['ocho', 'otto', 'osiem', 'ch → tt'],
      ['octubre', 'ottobre', 'październik', 'ct → tt'],
      ['doctor', 'dottore', 'lekarz, doktor', 'ct → tt'],
      ['hijo', 'figlio', 'syn', 'j → gli'],
    ],
  },
  {
    id: 'u03',
    week: 1,
    level: 'A1',
    title: 'Essere, avere e gli articoli',
    sub: 'Być i mieć, rodzajniki, „c’è / ci sono”',
    noteIsHtml: true,
    note: `
<p><b>essere</b>: sono, sei, è, siamo, siete, sono · <b>avere</b>: ho, hai, ha, abbiamo, avete, hanno (h jest nieme)</p>
<p>Włoski nie dzieli „być” na <i>ser / estar</i> tak jak hiszpański. <i>Essere</i> obejmuje oba: <i>Sono stanco</i> = <i>Estoy cansado</i>. <i>Stare</i> zostaje w <i>come stai? / sto bene</i> i w <i>stare + gerundio</i>.</p>
<p>„Mieć” to <b>avere</b>, nie <i>tenere</i> (<i>tenere</i> = trzymać): <i>ho fame</i> = <i>tengo hambre</i>.</p>
<p><b>Rodzajniki określone</b><br>męski: <b>il</b> libro · <b>lo</b> studente, lo zaino (przed s+spółgłoska, z, gn, ps) · <b>l’</b>amico (przed samogłoską)<br>żeński: <b>la</b> casa · <b>l’</b>acqua<br>liczba mnoga: <b>i</b> libri · <b>gli</b> studenti, gli amici · <b>le</b> case</p>
<p>Uwaga: <i>l’acqua</i> jest <b>żeńska</b>, choć po hiszpańsku mówisz <i>el agua</i>.</p>
<p><b>Nieokreślone:</b> un libro, uno studente, una casa, un’amica.</p>
<p><b>c’è / ci sono</b> = <i>hay</i>: <i>C’è un bar qui vicino?</i> · <i>Ci sono due treni.</i></p>`,
    items: [
      ['il libro', 'książka', 'el libro', 'Il libro è sul tavolo.', 'Książka jest na stole.'],
      ['lo studente', 'student', 'el estudiante', 'Lo studente è polacco.', 'Student jest Polakiem.'],
      ['l’amico', 'przyjaciel, kolega', 'el amigo', 'L’amico di Marco è simpatico.', 'Kolega Marca jest sympatyczny.'],
      ['la casa', 'dom', 'la casa', 'La casa è grande.', 'Dom jest duży.'],
      ['l’acqua', 'woda', 'el agua', 'L’acqua è fredda.', 'Woda jest zimna.'],
      ['lo zaino', 'plecak', 'la mochila', 'Lo zaino è pesante.', 'Plecak jest ciężki.'],
      ['il ragazzo', 'chłopak', 'el chico', 'Il ragazzo si chiama Luca.', 'Chłopak ma na imię Luca.'],
      ['la ragazza', 'dziewczyna', 'la chica', 'La ragazza è italiana.', 'Dziewczyna jest Włoszką.'],
      ['gli amici', 'przyjaciele', 'los amigos', 'Gli amici sono qui.', 'Przyjaciele są tutaj.'],
      ['le case', 'domy', 'las casas', 'Le case sono vecchie.', 'Domy są stare.'],
      ['l’uomo', 'mężczyzna, człowiek', 'el hombre', 'L’uomo è alto.', 'Mężczyzna jest wysoki.'],
      ['gli uomini', 'mężczyźni, ludzie', 'los hombres'],
      ['la donna', 'kobieta', 'la mujer', 'La donna è medico.', 'Kobieta jest lekarzem.'],
      ['il bambino', 'dziecko (chłopiec)', 'el niño', 'Il bambino dorme.', 'Dziecko śpi.'],
      ['la città', 'miasto', 'la ciudad', 'Roma è una città bellissima.', 'Rzym to przepiękne miasto.'],
      ['il lavoro', 'praca', 'el trabajo', 'Il lavoro è interessante.', 'Praca jest ciekawa.'],
      ['l’università', 'uniwersytet', 'la universidad', 'L’università è vicino al centro.', 'Uniwersytet jest blisko centrum.'],
      ['ho fame', 'jestem głodny', 'tengo hambre', 'Ho fame, mangiamo?', 'Jestem głodny, jemy?'],
      ['ho sete', 'chce mi się pić', 'tengo sed', 'Ho sete, c’è dell’acqua?', 'Chce mi się pić, jest woda?'],
      ['ho freddo', 'jest mi zimno', 'tengo frío', 'Ho freddo, chiudi la finestra?', 'Zimno mi, zamkniesz okno?'],
      ['quanti anni hai?', 'ile masz lat?', '¿cuántos años tienes?', 'Quanti anni hai? Ho trent’anni.', 'Ile masz lat? Mam trzydzieści lat.'],
      ['c’è', 'jest (istnieje, znajduje się)', 'hay', 'C’è un bar qui vicino?', 'Czy jest tu w pobliżu jakiś bar?'],
      ['ci sono', 'są (istnieją, znajdują się)', 'hay', 'Ci sono molti turisti.', 'Jest dużo turystów.'],
      ['stanco', 'zmęczony', 'cansado', 'Oggi sono molto stanco.', 'Dziś jestem bardzo zmęczony.'],
      ['contento', 'zadowolony', 'contento', 'Sono contento di essere qui.', 'Cieszę się, że tu jestem.'],
    ],
    conj: [
      { v: 'essere', pl: 'być', es: 'ser / estar', tense: 'presente', forms: ['sono', 'sei', 'è', 'siamo', 'siete', 'sono'], esForms: ['soy', 'eres', 'es', 'somos', 'sois', 'son'] },
      { v: 'avere', pl: 'mieć', es: 'tener', tense: 'presente', forms: ['ho', 'hai', 'ha', 'abbiamo', 'avete', 'hanno'], esForms: ['tengo', 'tienes', 'tiene', 'tenemos', 'tenéis', 'tienen'] },
    ],
  },
  {
    id: 'u04',
    week: 1,
    level: 'A1',
    title: 'Numeri, giorni e ore',
    sub: 'Liczby, dni tygodnia, godziny i ceny',
    noteIsHtml: true,
    note: `
<p>1–10: uno, due, tre, quattro, cinque, sei, sette, otto, nove, dieci · 11–20: undici, dodici, tredici, quattordici, quindici, sedici, diciassette, diciotto, diciannove, venti</p>
<p>Dziesiątki: venti, trenta, quaranta, cinquanta, sessanta, settanta, ottanta, novanta, cento. Przy 1 i 8 końcowa samogłoska znika: <i>ventuno, ventotto</i>.</p>
<p><b>Godziny:</b> <i>Che ore sono?</i> → <i>Sono le tre</i> (son las tres), ale <i>È l’una</i>, <i>è mezzogiorno</i>. <i>Alle otto</i> = o ósmej (a las ocho).</p>
<p>Dni tygodnia piszemy małą literą. Od poniedziałku do piątku mają akcent: <i>lunedì … venerdì</i>.</p>`,
    items: [
      ['uno', '1 (jeden)', 'uno'],
      ['due', '2 (dwa)', 'dos'],
      ['tre', '3 (trzy)', 'tres'],
      ['quattro', '4 (cztery)', 'cuatro'],
      ['cinque', '5 (pięć)', 'cinco'],
      ['sei', '6 (sześć)', 'seis'],
      ['sette', '7 (siedem)', 'siete'],
      ['otto', '8 (osiem)', 'ocho'],
      ['nove', '9 (dziewięć)', 'nueve'],
      ['dieci', '10 (dziesięć)', 'diez'],
      ['dodici', '12 (dwanaście)', 'doce'],
      ['quindici', '15 (piętnaście)', 'quince'],
      ['venti', '20 (dwadzieścia)', 'veinte'],
      ['trenta', '30 (trzydzieści)', 'treinta'],
      ['cinquanta', '50 (pięćdziesiąt)', 'cincuenta'],
      ['cento', '100 (sto)', 'cien'],
      ['mille', '1000 (tysiąc)', 'mil'],
      ['lunedì', 'poniedziałek', 'lunes', 'Lunedì lavoro.', 'W poniedziałek pracuję.'],
      ['martedì', 'wtorek', 'martes'],
      ['mercoledì', 'środa', 'miércoles'],
      ['giovedì', 'czwartek', 'jueves'],
      ['venerdì', 'piątek', 'viernes', 'Venerdì sera andiamo al cinema.', 'W piątek wieczorem idziemy do kina.'],
      ['sabato', 'sobota', 'sábado'],
      ['domenica', 'niedziela', 'domingo'],
      ['che ore sono?', 'która godzina?', '¿qué hora es?', 'Scusi, che ore sono?', 'Przepraszam, która godzina?'],
      ['sono le tre', 'jest trzecia', 'son las tres', 'Sono le tre e mezza.', 'Jest wpół do czwartej.'],
      ['oggi', 'dzisiaj', 'hoy', 'Oggi è sabato.', 'Dzisiaj jest sobota.'],
      ['domani', 'jutro', 'mañana', 'Domani parto per Roma.', 'Jutro wyjeżdżam do Rzymu.'],
      ['ieri', 'wczoraj', 'ayer'],
      ['la settimana', 'tydzień', 'la semana', 'La settimana prossima sono a Milano.', 'W przyszłym tygodniu jestem w Mediolanie.'],
      ['quanto costa?', 'ile kosztuje?', '¿cuánto cuesta?', 'Quanto costa il biglietto?', 'Ile kosztuje bilet?'],
      ['costa dieci euro', 'kosztuje dziesięć euro', 'cuesta diez euros'],
    ],
  },
  {
    id: 'u05',
    week: 2,
    level: 'A1',
    title: 'Al bar e al ristorante',
    sub: 'Zamawianie, płacenie, jedzenie i picie',
    noteIsHtml: true,
    note: `
<p><b>Vorrei…</b> (chciałbym, quisiera) to najbezpieczniejszy sposób zamawiania. Krócej: <b>Prendo…</b> (biorę) albo <b>Per me…</b> (dla mnie…).</p>
<p><i>Un caffè</i> to espresso. Cappuccino Włosi piją raczej rano. <i>Al banco</i> (przy barze, na stojąco) zwykle jest taniej niż przy stoliku.</p>
<p>W restauracji: <i>il primo</i> (makaron, risotto) → <i>il secondo</i> (mięso, ryba) + <i>il contorno</i> (dodatek) → <i>il dolce</i>. Na rachunku może pojawić się <i>il coperto</i> (opłata za nakrycie).</p>
<p>Pułapki z hiszpańskiego: <i>vino <b>rosso</b></i> (nie tinto) · <i>la colazione</i> = śniadanie · <i>il pranzo</i> = obiad w południe · <i>lo zucchero</i> jest męski i z „zz”.</p>`,
    items: [
      ['vorrei', 'chciałbym', 'quisiera', 'Vorrei un cappuccino, per favore.', 'Poproszę cappuccino.'],
      ['prendo', 'biorę, wezmę', 'tomo / pido', 'Prendo un cornetto alla crema.', 'Wezmę rogalika z kremem.'],
      ['un caffè', 'espresso', 'un café solo', 'Un caffè e un bicchiere d’acqua.', 'Espresso i szklankę wody.'],
      ['il cornetto', 'rogalik', 'el cruasán', 'Il cornetto è ancora caldo.', 'Rogalik jest jeszcze ciepły.'],
      ['la colazione', 'śniadanie', 'el desayuno', 'Facciamo colazione al bar.', 'Jemy śniadanie w barze.'],
      ['il pranzo', 'obiad (w południe)', 'el almuerzo', 'Il pranzo è all’una.', 'Obiad jest o pierwszej.'],
      ['la cena', 'kolacja', 'la cena', 'Stasera la cena è da me.', 'Dziś kolacja u mnie.'],
      ['un tavolo per due', 'stolik dla dwóch osób', 'una mesa para dos', 'Buonasera, un tavolo per due?', 'Dobry wieczór, stolik dla dwóch?'],
      ['il menù', 'menu, karta', 'la carta', 'Possiamo vedere il menù?', 'Możemy zobaczyć menu?'],
      ['il cameriere', 'kelner', 'el camarero', 'Il cameriere è molto gentile.', 'Kelner jest bardzo miły.'],
      ['da bere', 'do picia', 'para beber', 'Cosa prendete da bere?', 'Co weźmiecie do picia?'],
      ['l’acqua frizzante', 'woda gazowana', 'el agua con gas', 'Una bottiglia d’acqua frizzante.', 'Butelka wody gazowanej.'],
      ['l’acqua naturale', 'woda niegazowana', 'el agua sin gas'],
      ['il vino rosso', 'czerwone wino', 'el vino tinto', 'Un bicchiere di vino rosso.', 'Kieliszek czerwonego wina.'],
      ['la birra', 'piwo', 'la cerveza', 'Una birra piccola, per favore.', 'Małe piwo poproszę.'],
      ['il bicchiere', 'szklanka, kieliszek', 'el vaso / la copa'],
      ['il primo', 'pierwsze danie (makaron, risotto)', 'el primer plato', 'Come primo prendo la carbonara.', 'Na pierwsze danie biorę carbonarę.'],
      ['il secondo', 'drugie danie (mięso, ryba)', 'el segundo plato'],
      ['il contorno', 'dodatek (warzywa, sałatka)', 'la guarnición', 'Come contorno, patate al forno.', 'Jako dodatek pieczone ziemniaki.'],
      ['il dolce', 'deser', 'el postre', 'Per dolce, un tiramisù.', 'Na deser tiramisu.'],
      ['il pane', 'chleb', 'el pan'],
      ['lo zucchero', 'cukier', 'el azúcar', 'Un caffè senza zucchero.', 'Espresso bez cukru.'],
      ['senza', 'bez', 'sin', 'Una pizza senza formaggio?', 'Pizza bez sera?'],
      ['buonissimo', 'przepyszny', 'buenísimo / riquísimo', 'Questo risotto è buonissimo!', 'To risotto jest przepyszne!'],
      ['il conto', 'rachunek', 'la cuenta', 'Il conto, per favore.', 'Poproszę rachunek.'],
      ['posso pagare con la carta?', 'mogę zapłacić kartą?', '¿puedo pagar con tarjeta?', 'Scusi, posso pagare con la carta?', 'Przepraszam, mogę zapłacić kartą?'],
      ['lo scontrino', 'paragon', 'el tique', 'Ecco lo scontrino.', 'Oto paragon.'],
      ['il coperto', 'opłata za nakrycie', 'el cubierto / el servicio', 'Il coperto costa due euro.', 'Nakrycie kosztuje dwa euro.'],
    ],
  },
  {
    id: 'u06',
    week: 2,
    level: 'A1',
    title: 'I verbi regolari',
    sub: 'Czas teraźniejszy: -are, -ere, -ire, -isc-',
    noteIsHtml: true,
    note: `
<p><b>-are</b> (parlare): parl<b>o</b>, parl<b>i</b>, parl<b>a</b>, parl<b>iamo</b>, parl<b>ate</b>, parl<b>ano</b></p>
<p><b>-ere</b> (prendere): prend<b>o</b>, prend<b>i</b>, prend<b>e</b>, prend<b>iamo</b>, prend<b>ete</b>, prend<b>ono</b></p>
<p><b>-ire</b> (dormire): dorm<b>o</b>, dorm<b>i</b>, dorm<b>e</b>, dorm<b>iamo</b>, dorm<b>ite</b>, dorm<b>ono</b></p>
<p><b>-ire z -isc-</b> (capire, finire, preferire): cap<b>isco</b>, cap<b>isci</b>, cap<b>isce</b>, capiamo, capite, cap<b>iscono</b></p>
<p><b>Największa pułapka z hiszpańskiego:</b> forma „tu” kończy się na <b>-i</b>, nie na -s: <i>hablas → parli</i>, <i>comes → mangi</i>. Forma „noi” zawsze ma <b>-iamo</b>.</p>
<p>Zaimki zwykle pomijamy, jak w hiszpańskim. Forma grzecznościowa <i>Lei</i> (= usted) łączy się z 3. osobą: <i>Lei parla inglese?</i></p>
<p>Pisownia: <i>cercare → cerchi</i>, <i>pagare → paghi</i> (dodajemy h, żeby zachować twardy dźwięk).</p>`,
    items: [
      ['parlare', 'mówić', 'hablar', 'Parli italiano?', 'Mówisz po włosku?'],
      ['mangiare', 'jeść', 'comer', 'Mangiamo una pizza stasera?', 'Zjemy dziś wieczorem pizzę?'],
      ['lavorare', 'pracować', 'trabajar', 'Lavoro in un ufficio in centro.', 'Pracuję w biurze w centrum.'],
      ['studiare', 'uczyć się, studiować', 'estudiar', 'Studio italiano ogni giorno.', 'Uczę się włoskiego codziennie.'],
      ['abitare', 'mieszkać', 'vivir', 'Dove abiti?', 'Gdzie mieszkasz?'],
      ['comprare', 'kupować', 'comprar', 'Compro il pane al supermercato.', 'Kupuję chleb w supermarkecie.'],
      ['pagare', 'płacić', 'pagar', 'Pago io!', 'Ja płacę!'],
      ['cercare', 'szukać', 'buscar', 'Cerco un appartamento.', 'Szukam mieszkania.'],
      ['aspettare', 'czekać', 'esperar', 'Ti aspetto davanti alla stazione.', 'Czekam na ciebie przed dworcem.'],
      ['guardare', 'patrzeć, oglądać', 'mirar', 'Guardiamo un film?', 'Obejrzymy film?'],
      ['ascoltare', 'słuchać', 'escuchar', 'Ascolto un podcast in italiano.', 'Słucham podcastu po włosku.'],
      ['arrivare', 'przyjeżdżać, docierać', 'llegar', 'Il treno arriva alle nove.', 'Pociąg przyjeżdża o dziewiątej.'],
      ['tornare', 'wracać', 'volver', 'Torno a casa tardi.', 'Wracam do domu późno.'],
      ['prendere', 'brać, łapać (np. pociąg)', 'tomar / coger', 'Prendo il treno delle otto.', 'Jadę pociągiem o ósmej.'],
      ['vedere', 'widzieć', 'ver', 'Ci vediamo domani!', 'Do zobaczenia jutro!'],
      ['leggere', 'czytać', 'leer', 'Leggo il giornale la mattina.', 'Rano czytam gazetę.'],
      ['scrivere', 'pisać', 'escribir', 'Scrivo un messaggio a Marco.', 'Piszę wiadomość do Marca.'],
      ['vivere', 'żyć, mieszkać', 'vivir', 'Vivo in Polonia.', 'Mieszkam w Polsce.'],
      ['dormire', 'spać', 'dormir', 'Dormo otto ore.', 'Śpię osiem godzin.'],
      ['partire', 'wyjeżdżać', 'salir / partir', 'Parto per l’Italia a febbraio.', 'W lutym wyjeżdżam do Włoch.'],
      ['aprire', 'otwierać', 'abrir', 'A che ora apre il museo?', 'O której otwierają muzeum?'],
      ['capire', 'rozumieć', 'entender', 'Capisco quasi tutto.', 'Rozumiem prawie wszystko.'],
      ['finire', 'kończyć', 'terminar', 'Finisco di lavorare alle sei.', 'Kończę pracę o szóstej.'],
      ['preferire', 'woleć', 'preferir', 'Preferisco il tè.', 'Wolę herbatę.'],
    ],
    conj: [
      { v: 'parlare', pl: 'mówić', es: 'hablar', tense: 'presente', forms: ['parlo', 'parli', 'parla', 'parliamo', 'parlate', 'parlano'], esForms: ['hablo', 'hablas', 'habla', 'hablamos', 'habláis', 'hablan'] },
      { v: 'mangiare', pl: 'jeść', es: 'comer', tense: 'presente', forms: ['mangio', 'mangi', 'mangia', 'mangiamo', 'mangiate', 'mangiano'] },
      { v: 'prendere', pl: 'brać', es: 'tomar', tense: 'presente', forms: ['prendo', 'prendi', 'prende', 'prendiamo', 'prendete', 'prendono'], esForms: ['tomo', 'tomas', 'toma', 'tomamos', 'tomáis', 'toman'] },
      { v: 'dormire', pl: 'spać', es: 'dormir', tense: 'presente', forms: ['dormo', 'dormi', 'dorme', 'dormiamo', 'dormite', 'dormono'], esForms: ['duermo', 'duermes', 'duerme', 'dormimos', 'dormís', 'duermen'] },
      { v: 'capire', pl: 'rozumieć', es: 'entender', tense: 'presente', forms: ['capisco', 'capisci', 'capisce', 'capiamo', 'capite', 'capiscono'] },
      { v: 'cercare', pl: 'szukać', es: 'buscar', tense: 'presente', forms: ['cerco', 'cerchi', 'cerca', 'cerchiamo', 'cercate', 'cercano'] },
    ],
  },
  {
    id: 'u07',
    week: 2,
    level: 'A1',
    title: 'Falsi amici',
    sub: 'Słowa, które po hiszpańsku znaczą coś innego',
    noteIsHtml: true,
    note: `
<p>Te słowa wyglądają znajomo, ale znaczą co innego niż w hiszpańskim. Ćwiczenia pokazują Ci hiszpańskie znaczenie jako pułapkę.</p>
<p>Najgroźniejsze w codziennych sytuacjach: <i>burro</i> (masło), <i>salire</i> (wchodzić), <i>caldo</i> (ciepły), <i>camera</i> (pokój), <i>imbarazzata</i> (zawstydzona).</p>`,
    ff: [
      ['burro', 'masło', 'osioł', 'burro'],
      ['salire', 'wchodzić (w górę), wsiadać', 'wychodzić', 'salir'],
      ['caldo', 'ciepły, gorący', 'rosół', 'caldo'],
      ['guardare', 'patrzeć', 'chować, przechowywać', 'guardar'],
      ['subito', 'natychmiast', 'nagły', 'súbito'],
      ['aceto', 'ocet', 'olej', 'aceite'],
      ['largo', 'szeroki', 'długi', 'largo'],
      ['tenere', 'trzymać', 'mieć', 'tener'],
      ['camera', 'pokój (sypialnia, hotelowy)', 'aparat fotograficzny', 'cámara'],
      ['gamba', 'noga', 'krewetka', 'gamba'],
      ['topo', 'mysz', 'kret', 'topo'],
      ['negozio', 'sklep', 'interes, biznes', 'negocio'],
      ['autista', 'kierowca', 'osoba z autyzmem', 'autista'],
      ['imbarazzata', 'zawstydzona', 'w ciąży', 'embarazada'],
      ['morbido', 'miękki', 'chorobliwy', 'mórbido'],
      ['intendere', 'zamierzać, mieć na myśli', 'rozumieć', 'entender'],
      ['squadra', 'drużyna', 'ekierka, eskadra', 'escuadra'],
    ],
  },
  {
    id: 'u08',
    week: 3,
    level: 'A1',
    title: 'I verbi irregolari',
    sub: 'fare, andare, venire, volere, potere, dovere, stare, sapere, uscire',
    noteIsHtml: true,
    note: `
<p>Te czasowniki pojawiają się w co drugim zdaniu, więc ćwiczysz je jako osobne karty odmiany.</p>
<p><b>volere / potere / dovere + bezokolicznik</b> działają jak w hiszpańskim: <i>Voglio imparare</i> (quiero aprender), <i>Posso entrare?</i>, <i>Devo lavorare</i> (tengo que trabajar).</p>
<p><b>andare a</b> + miasto, <b>andare in</b> + kraj: <i>Vado a Roma</i>, <i>Vado in Italia</i>. Hiszpański używa tu jednego <i>a</i>.</p>
<p><b>uscire</b> = wychodzić (salir!), a <b>salire</b> = wchodzić. <b>sapere</b> = wiedzieć / umieć: <i>Non lo so</i>, <i>So nuotare</i>.</p>`,
    items: [
      ['fare', 'robić', 'hacer', 'Cosa fai stasera?', 'Co robisz dziś wieczorem?'],
      ['andare', 'iść, jechać', 'ir', 'Vado a Roma in treno.', 'Jadę do Rzymu pociągiem.'],
      ['venire', 'przychodzić, przyjeżdżać', 'venir', 'Vieni con me?', 'Idziesz ze mną?'],
      ['volere', 'chcieć', 'querer', 'Voglio imparare l’italiano.', 'Chcę nauczyć się włoskiego.'],
      ['potere', 'móc', 'poder', 'Posso entrare?', 'Mogę wejść?'],
      ['dovere', 'musieć', 'tener que / deber', 'Domani devo lavorare.', 'Jutro muszę pracować.'],
      ['stare', 'czuć się, przebywać, zostawać', 'estar / quedarse', 'Sto a casa stasera.', 'Dziś wieczorem zostaję w domu.'],
      ['sapere', 'wiedzieć, umieć', 'saber', 'Non lo so.', 'Nie wiem.'],
      ['uscire', 'wychodzić', 'salir', 'Esco con gli amici.', 'Wychodzę z przyjaciółmi.'],
      ['bere', 'pić', 'beber', 'Cosa bevi?', 'Co pijesz?'],
      ['dire', 'mówić, powiedzieć', 'decir', 'Come si dice in italiano?', 'Jak to się mówi po włosku?'],
      ['dare', 'dawać', 'dar', 'Mi dai il numero?', 'Dasz mi numer?'],
    ],
    conj: [
      { v: 'fare', pl: 'robić', es: 'hacer', tense: 'presente', forms: ['faccio', 'fai', 'fa', 'facciamo', 'fate', 'fanno'], esForms: ['hago', 'haces', 'hace', 'hacemos', 'hacéis', 'hacen'] },
      { v: 'andare', pl: 'iść, jechać', es: 'ir', tense: 'presente', forms: ['vado', 'vai', 'va', 'andiamo', 'andate', 'vanno'], esForms: ['voy', 'vas', 'va', 'vamos', 'vais', 'van'] },
      { v: 'venire', pl: 'przychodzić', es: 'venir', tense: 'presente', forms: ['vengo', 'vieni', 'viene', 'veniamo', 'venite', 'vengono'], esForms: ['vengo', 'vienes', 'viene', 'venimos', 'venís', 'vienen'] },
      { v: 'volere', pl: 'chcieć', es: 'querer', tense: 'presente', forms: ['voglio', 'vuoi', 'vuole', 'vogliamo', 'volete', 'vogliono'] },
      { v: 'potere', pl: 'móc', es: 'poder', tense: 'presente', forms: ['posso', 'puoi', 'può', 'possiamo', 'potete', 'possono'], esForms: ['puedo', 'puedes', 'puede', 'podemos', 'podéis', 'pueden'] },
      { v: 'dovere', pl: 'musieć', es: 'deber', tense: 'presente', forms: ['devo', 'devi', 'deve', 'dobbiamo', 'dovete', 'devono'] },
      { v: 'stare', pl: 'czuć się, przebywać', es: 'estar', tense: 'presente', forms: ['sto', 'stai', 'sta', 'stiamo', 'state', 'stanno'], esForms: ['estoy', 'estás', 'está', 'estamos', 'estáis', 'están'] },
      { v: 'sapere', pl: 'wiedzieć', es: 'saber', tense: 'presente', forms: ['so', 'sai', 'sa', 'sappiamo', 'sapete', 'sanno'] },
      { v: 'uscire', pl: 'wychodzić', es: 'salir', tense: 'presente', forms: ['esco', 'esci', 'esce', 'usciamo', 'uscite', 'escono'] },
      { v: 'bere', pl: 'pić', es: 'beber', tense: 'presente', forms: ['bevo', 'bevi', 'beve', 'beviamo', 'bevete', 'bevono'] },
    ],
  },
  {
    id: 'u09',
    week: 3,
    level: 'A1',
    title: 'In città',
    sub: 'Transport, bilety i pytanie o drogę',
    noteIsHtml: true,
    note: `
<p>Bilet na pociąg regionalny albo autobus często trzeba <b>skasować</b> przed jazdą: <i>convalidare il biglietto</i>.</p>
<p>Środki transportu łączą się z <b>in</b>: <i>in treno, in autobus, in macchina</i>, ale pieszo to <i>a piedi</i>.</p>
<p>Pytanie o drogę: <i>Scusi, per andare alla stazione?</i> · Odpowiedzi: <i>sempre dritto, a destra, a sinistra, è vicino / è lontano</i>.</p>
<p>Uwaga: <i>sinistra</i> = izquierda. Słowo kojarzy się ze „złowieszczym”, ale tu znaczy po prostu „lewo”.</p>`,
    items: [
      ['la stazione', 'dworzec, stacja', 'la estación', 'La stazione è lontana?', 'Dworzec jest daleko?'],
      ['il biglietto', 'bilet', 'el billete', 'Un biglietto per Firenze, per favore.', 'Poproszę bilet do Florencji.'],
      ['andata e ritorno', 'w obie strony', 'ida y vuelta', 'Andata e ritorno, seconda classe.', 'W obie strony, druga klasa.'],
      ['il binario', 'peron (tor)', 'el andén / la vía', 'Il treno parte dal binario tre.', 'Pociąg odjeżdża z toru trzeciego.'],
      ['il treno', 'pociąg', 'el tren', 'Il treno è in ritardo.', 'Pociąg jest opóźniony.'],
      ['in ritardo', 'spóźniony, opóźniony', 'con retraso', 'Scusa, sono in ritardo!', 'Przepraszam, jestem spóźniony!'],
      ['l’autobus', 'autobus', 'el autobús', 'Prendo l’autobus numero 64.', 'Jadę autobusem numer 64.'],
      ['la fermata', 'przystanek', 'la parada', 'Dov’è la fermata dell’autobus?', 'Gdzie jest przystanek autobusowy?'],
      ['la metropolitana', 'metro', 'el metro', 'La metropolitana è veloce.', 'Metro jest szybkie.'],
      ['convalidare il biglietto', 'skasować bilet', 'validar el billete', 'Devi convalidare il biglietto prima di salire.', 'Musisz skasować bilet przed wejściem.'],
      ['a che ora parte?', 'o której odjeżdża?', '¿a qué hora sale?', 'A che ora parte il prossimo treno?', 'O której odjeżdża następny pociąg?'],
      ['devo cambiare?', 'muszę się przesiadać?', '¿tengo que hacer transbordo?', 'Per Napoli devo cambiare?', 'Do Neapolu muszę się przesiadać?'],
      ['dov’è…?', 'gdzie jest…?', '¿dónde está…?', 'Dov’è il Colosseo?', 'Gdzie jest Koloseum?'],
      ['a destra', 'w prawo, po prawej', 'a la derecha', 'Giri a destra al semaforo.', 'Proszę skręcić w prawo na światłach.'],
      ['a sinistra', 'w lewo, po lewej', 'a la izquierda', 'La farmacia è a sinistra.', 'Apteka jest po lewej.'],
      ['sempre dritto', 'cały czas prosto', 'todo recto', 'Vada sempre dritto.', 'Proszę iść cały czas prosto.'],
      ['vicino', 'blisko', 'cerca', 'L’albergo è vicino al centro.', 'Hotel jest blisko centrum.'],
      ['lontano', 'daleko', 'lejos', 'È lontano da qui?', 'Czy to daleko stąd?'],
      ['a piedi', 'pieszo', 'a pie', 'Andiamo a piedi, è vicino.', 'Chodźmy pieszo, to blisko.'],
      ['la strada', 'ulica, droga', 'la calle / la carretera', 'Questa strada va in centro?', 'Czy ta ulica prowadzi do centrum?'],
      ['il negozio', 'sklep', 'la tienda', 'Il negozio chiude alle otto.', 'Sklep zamykają o ósmej.'],
      ['la farmacia', 'apteka', 'la farmacia'],
      ['l’albergo', 'hotel', 'el hotel', 'Cerco un albergo economico.', 'Szukam taniego hotelu.'],
      ['quanto ci vuole?', 'ile to zajmie?', '¿cuánto se tarda?', 'Quanto ci vuole a piedi?', 'Ile to zajmie pieszo?'],
    ],
  },
];

/**
 * Plan dalszych tematów (tyg. 3–10 i dalej). AI generuje z nich jednostki
 * w formacie Unit, odwołując się do słownictwa, które uczeń już zna.
 */
export const ROADMAP: RoadmapTopic[] = [
  { id: 'g10', week: 3, level: 'A1', title: 'Preposizioni articolate e la casa', sub: 'al, del, nel, sul… i mieszkanie', brief: 'Przyimki ściągnięte (a/di/da/in/su + rodzajnik), słownictwo mieszkania i wynajmu (affitto, stanza, cucina, bagno, bolletta, padrone di casa), opis gdzie co jest.' },
  { id: 'g11', week: 4, level: 'A1', title: 'La routine e i verbi riflessivi', sub: 'Dzień codzienny, czasowniki zwrotne', brief: 'Czasowniki zwrotne (svegliarsi, alzarsi, lavarsi, vestirsi, chiamarsi, sentirsi) w presente, godziny, częstotliwość (sempre, spesso, di solito, mai). Odmiana 2-3 czasowników zwrotnych.' },
  { id: 'g12', week: 4, level: 'A2', title: 'Fare la spesa', sub: 'Zakupy, ilości, partitivo, „ne”', brief: 'Zakupy spożywcze i w sklepie, ilości (un etto, un chilo, una bottiglia), rodzajnik cząstkowy (del, della, dei), zaimek ne (ne vorrei due). Porównanie z hiszpańskim, który nie ma ne.' },
  { id: 'g13', week: 5, level: 'A2', title: 'Il passato prossimo con avere', sub: 'Czas przeszły z avere', brief: 'Passato prossimo z avere, imiesłowy regularne i najważniejsze nieregularne (fatto, detto, visto, preso, letto, scritto, aperto, bevuto). Kontrast z hiszpańskim: w mowie passato prossimo zastępuje indefinido. Odmiana w tense "passato prossimo" dla 2-3 czasowników.' },
  { id: 'g14', week: 5, level: 'A2', title: 'Il passato prossimo con essere', sub: 'Czas przeszły z essere i uzgadnianie', brief: 'Passato prossimo z essere (andare, venire, partire, arrivare, uscire, tornare, nascere, stare, essere), uzgadnianie imiesłowu (sono andato/andata), czasowniki zwrotne w przeszłym. Największa interferencja: hiszpański ma tylko haber.' },
  { id: 'g15', week: 6, level: 'A2', title: 'Ci e ne, in giro per l’Italia', sub: 'Zaimki ci i ne, podróże', brief: 'Partykuła ci (miejsce: ci vado, ci sono stato; ci vuole), ne (ilość i temat), wyrażenia podróżne, rezerwacje, hotel, problemy w podróży.' },
  { id: 'g16', week: 7, level: 'A2', title: 'L’imperfetto', sub: 'Imperfetto vs passato prossimo', brief: 'Imperfetto (formy regularne i essere: ero, eri…), użycie: opis, zwyczaj w przeszłości, tło; kontrast z passato prossimo. Hiszpański ma podobny podział imperfecto/indefinido, więc pokaż analogię. Odmiana w tense "imperfetto".' },
  { id: 'g17', week: 7, level: 'A2', title: 'Il futuro e i progetti', sub: 'Czas przyszły, plany', brief: 'Futuro semplice (regularne + sarò, avrò, andrò, farò, verrò, vorrò, potrò), plany i zamiary, przyszłość wyrażana czasem teraźniejszym, wyrażenia czasu (fra due giorni, l’anno prossimo).' },
  { id: 'g18', week: 8, level: 'A2', title: 'I pronomi', sub: 'Zaimki dopełnienia bliższego i dalszego', brief: 'Zaimki diretti (mi, ti, lo, la, ci, vi, li, le) i indiretti (mi, ti, gli, le, ci, vi, gli), pozycja przed czasownikiem i przy bezokoliczniku, mi piace / mi piacciono. Kontrast z hiszpańskim le/lo i gli.' },
  { id: 'g19', week: 9, level: 'A2', title: 'Il condizionale', sub: 'Tryb warunkowy, uprzejme prośby', brief: 'Condizionale presente (vorrei, potrei, dovrei, sarebbe, mi piacerebbe), uprzejme prośby i rady, rozmowy w urzędzie, banku, przy wynajmie.' },
  { id: 'g20', week: 9, level: 'A2', title: 'L’imperativo e la salute', sub: 'Tryb rozkazujący, lekarz i apteka', brief: 'Imperativo (tu, noi, voi, forma Lei: prenda, giri, vada), instrukcje i wskazówki; ciało, objawy, u lekarza i w aptece (mi fa male…, ho la febbre, la ricetta).' },
  { id: 'g21', week: 10, level: 'A2', title: 'Opinioni e conversazione', sub: 'Wyrażanie opinii, small talk', brief: 'Wyrażanie opinii (secondo me, penso che + indicativo w prostych przypadkach, mi sembra), zgoda i niezgoda, łączniki (però, quindi, invece, anche se), small talk o pracy, studiach i sporcie.' },
  { id: 'g22', week: 12, level: 'B1', title: 'Il congiuntivo presente', sub: 'Tryb łączący — wprowadzenie', brief: 'Congiuntivo presente po penso che, credo che, spero che, è importante che, bisogna che; formy regularne i essere/avere/fare/andare. Analogia z subjuntivo, z różnicami w użyciu.' },
  { id: 'g23', week: 13, level: 'B1', title: 'Pronomi combinati', sub: 'glielo, me lo, ce ne…', brief: 'Zaimki łączone (me lo, te la, glielo, ce ne), pozycja, czasy złożone z zaimkami (gliel’ho detto). Porównanie z hiszpańskim se lo.' },
  { id: 'g24', week: 14, level: 'B1', title: 'Il lavoro e la vita in Italia', sub: 'Praca, urzędy, życie codzienne', brief: 'Słownictwo pracy i biura, rozmowa o pracy, e-mail formalny, urzędy (codice fiscale, permesso, residenza, ufficio), wynajem i rachunki.' },
];
