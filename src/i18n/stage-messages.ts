import type { AppLocale } from '../domain'

// Stage copy, 24 December 2026. Order: en, he, es, fr, de, it, pt, ru, ja, ar.
// Read in the dark, in a second: what is happening, and what the next press does.
const copy = [
  // GO while Fade out all is still fading, and the line under GO right after it.
  ['stage.fadingOut', 'Fading out {number}', '{number} בדעיכה', 'Bajando {number}', '{number} en fondu', '{number} blendet aus', '{number} in dissolvenza', 'Baixando {number}', '{number} затихает', '{number} フェード中', 'تلاشي {number}'],
  ['stage.faded', '{number} faded out. Press GO for {next}.', '{number} דעך. לחצו GO ל־{next}.', '{number} terminó con fundido. Pulsa GO para {next}.', '{number} est coupé en fondu. Appuyez sur GO pour {next}.', '{number} ist ausgeblendet. GO drücken für {next}.', '{number} è sfumato. Premi GO per {next}.', '{number} terminou com fade. Toque em GO para {next}.', '{number} затих. Нажмите GO, чтобы запустить {next}.', '{number}はフェードアウトしました。GOを押すと{next}が始まります。', 'تلاشت {number}. اضغط GO لتشغيل {next}.'],
  ['stage.leaveBlackout', 'Hold to leave', 'לחיצה ארוכה ליציאה', 'Mantén para salir', 'Maintenir pour sortir', 'Halten zum Beenden', 'Tieni per uscire', 'Segure para sair', 'Удерживайте для выхода', '長押しで解除', 'اضغط مطولًا للخروج'],
  // The song list during a show.
  ['stage.songsHelp', 'Tap a song, then get it ready. Nothing plays until you press GO.', 'בחרו שיר ואז הכינו אותו. שום דבר לא יתנגן עד שתלחצו GO.', 'Toca una canción y prepárala. Nada suena hasta que pulses GO.', 'Touchez un morceau, puis préparez-le. Rien ne joue avant GO.', 'Song antippen, dann bereitstellen. Bis GO spielt nichts.', 'Tocca un brano e preparalo. Non suona nulla finché non premi GO.', 'Toque em uma música e prepare-a. Nada toca até você apertar GO.', 'Коснитесь трека и подготовьте его. Ничего не зазвучит до GO.', '曲を選んで準備します。GOを押すまで何も再生されません。', 'اختر أغنية ثم جهّزها. لا يبدأ شيء حتى تضغط GO.'],
  ['stage.markHint', 'Chooses this song. Nothing changes until you get it ready.', 'בוחר את השיר הזה. שום דבר לא משתנה עד שתכינו אותו.', 'Elige esta canción. Nada cambia hasta que la prepares.', 'Choisit ce morceau. Rien ne change tant que vous ne le préparez pas.', 'Wählt diesen Song. Nichts ändert sich, bis du ihn bereitstellst.', 'Sceglie questo brano. Nulla cambia finché non lo prepari.', 'Escolhe esta música. Nada muda até você prepará-la.', 'Выбирает этот трек. Ничего не изменится, пока вы его не подготовите.', 'この曲を選びます。準備するまで何も変わりません。', 'يختار هذه الأغنية. لا يتغير شيء حتى تجهّزها.'],
  ['stage.getReady', 'Get {number} ready', 'הכנת {number}', 'Preparar {number}', 'Préparer {number}', '{number} bereitstellen', 'Prepara {number}', 'Preparar {number}', 'Подготовить {number}', '{number}を準備', 'تجهيز {number}'],
  ['stage.fadesFirst', 'Fades out {number}', '{number} יידעך', 'Baja {number}', 'Coupe {number} en fondu', 'Blendet {number} aus', 'Sfuma {number}', 'Baixa {number}', '{number} затихнет', '{number}をフェードアウト', 'تتلاشى {number}'],
  ['stage.playing', 'Playing', 'מתנגן', 'Suena', 'En cours', 'Läuft', 'In corso', 'Tocando', 'Играет', '再生中', 'قيد التشغيل'],
  ['stage.moreTools', 'More tools', 'כלים נוספים', 'Más herramientas', 'Autres outils', 'Weitere Werkzeuge', 'Altri strumenti', 'Mais ferramentas', 'Другие инструменты', 'その他のツール', 'أدوات أخرى'],
  ['stage.playAgain', 'Play {number} again now', 'לנגן שוב את {number} עכשיו', 'Repetir {number} ahora', 'Rejouer {number} maintenant', '{number} jetzt noch einmal', 'Riproduci di nuovo {number}', 'Tocar {number} de novo agora', 'Сыграть {number} ещё раз', '{number}を今すぐもう一度', 'تشغيل {number} مجددًا الآن'],
  ['stage.confirmExit', 'Tap again to end the show', 'לחצו שוב לסיום המופע', 'Toca otra vez para terminar', 'Touchez encore pour terminer', 'Noch einmal tippen zum Beenden', 'Tocca ancora per terminare', 'Toque de novo para encerrar', 'Нажмите ещё раз, чтобы завершить', 'もう一度タップで終了', 'اضغط مجددًا لإنهاء العرض'],
  // The output badge names where the phone sends the sound, never what the room hears.
  ['stage.output.speaker', 'Phone speaker', 'רמקול הטלפון', 'Altavoz del móvil', 'Haut-parleur', 'Handy-Lautsprecher', 'Altoparlante', 'Alto-falante', 'Динамик телефона', '本体スピーカー', 'مكبّر الهاتف'],
  ['stage.output.wired', 'Cable', 'כבל', 'Cable', 'Câble', 'Kabel', 'Cavo', 'Cabo', 'Кабель', 'ケーブル', 'سلك'],
  ['stage.output.usb', 'USB', 'USB', 'USB', 'USB', 'USB', 'USB', 'USB', 'USB', 'USB', 'USB'],
  ['stage.output.bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth', 'Bluetooth'],
  ['stage.output.hdmi', 'HDMI', 'HDMI', 'HDMI', 'HDMI', 'HDMI', 'HDMI', 'HDMI', 'HDMI', 'HDMI', 'HDMI'],
  ['stage.output.airplay', 'AirPlay', 'AirPlay', 'AirPlay', 'AirPlay', 'AirPlay', 'AirPlay', 'AirPlay', 'AirPlay', 'AirPlay', 'AirPlay'],
  ['stage.output.other', 'Other output', 'יציאה אחרת', 'Otra salida', 'Autre sortie', 'Anderer Ausgang', 'Altra uscita', 'Outra saída', 'Другой выход', 'その他の出力', 'مخرج آخر'],
  ['stage.outputHelp', 'The sound leaves the phone here. The app can’t hear the room, so listen once.', 'מכאן הצליל יוצא מהטלפון. האפליקציה לא שומעת את האולם, אז הקשיבו פעם אחת.', 'El sonido sale del móvil por aquí. La app no oye la sala: escúchala una vez.', 'Le son sort du téléphone par ici. L’app n’entend pas la salle : écoutez une fois.', 'Hier verlässt der Ton das Handy. Die App hört den Saal nicht, also einmal hinhören.', 'Il suono esce dal telefono da qui. L’app non sente la sala: ascolta una volta.', 'O som sai do celular por aqui. O app não ouve a sala: escute uma vez.', 'Здесь звук выходит из телефона. Приложение не слышит зал, проверьте на слух.', '音はここから出ます。会場の音はアプリに聞こえないので、一度確認してください。', 'يخرج الصوت من الهاتف من هنا. التطبيق لا يسمع القاعة، فاستمع مرة واحدة.'],
  ['stage.speakerHelp', 'The sound plays from the phone itself. Connect your cable or Bluetooth.', 'הצליל יוצא מהטלפון עצמו. חברו כבל או Bluetooth.', 'El sonido sale del propio móvil. Conecta el cable o Bluetooth.', 'Le son sort du téléphone lui-même. Branchez le câble ou le Bluetooth.', 'Der Ton kommt aus dem Handy selbst. Kabel oder Bluetooth verbinden.', 'Il suono esce dal telefono stesso. Collega il cavo o il Bluetooth.', 'O som sai do próprio celular. Conecte o cabo ou o Bluetooth.', 'Звук идёт из самого телефона. Подключите кабель или Bluetooth.', '音は本体から出ています。ケーブルかBluetoothをつないでください。', 'يصدر الصوت من الهاتف نفسه. وصّل السلك أو Bluetooth.'],
  // Rehearsal reached the end: the performer's own answer, one tap away.
  ['stage.markRehearsed', 'It went well, mark as rehearsed', 'עבר טוב, לסמן שעשינו חזרה', 'Salió bien, marcar como ensayada', 'C’était bon, marquer comme répété', 'Lief gut, als geprobt markieren', 'È andata bene, segna come provato', 'Deu certo, marcar como ensaiada', 'Всё хорошо, отметить репетицию', '問題なし。リハーサル済みにする', 'سارت جيدًا، علّمها كمُجرَّبة'],
] as const

type Key = typeof copy[number][0]
type Catalogue = Record<Key, string>
const locales = ['en', 'he', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'ar'] as const satisfies readonly AppLocale[]
export const stageEnglish = Object.fromEntries(copy.map((row) => [row[0], row[1]])) as Catalogue
export const stageTranslations = Object.fromEntries(locales.slice(1).map((locale, index) => [locale, Object.fromEntries(copy.map((row) => [row[0], row[index + 2]]))])) as Record<Exclude<AppLocale, 'en'>, Catalogue>
