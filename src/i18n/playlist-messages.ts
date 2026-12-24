import type { AppLocale } from '../domain'

// Playlist copy, 24 December 2026. Order: en, he, es, fr, de, it, pt, ru, ja, ar.
const copy = [
  // An empty playlist asks for one thing, in the words of the key that does it.
  ['playlist.empty', 'Add your first songs', 'הוסיפו את השירים הראשונים', 'Añade tus primeras canciones', 'Ajoutez vos premiers morceaux', 'Füge deine ersten Songs hinzu', 'Aggiungi i tuoi primi brani', 'Adicione suas primeiras músicas', 'Добавьте первые треки', '最初の曲を追加しましょう', 'أضف أغانيك الأولى'],
  ['playlist.emptyHelp', 'Tap {import} and choose the music files on this phone.', 'לחצו על ״{import}״ ובחרו קובצי מוזיקה מהטלפון.', 'Pulsa {import} y elige los archivos de música de este teléfono.', 'Appuyez sur {import} et choisissez les fichiers audio de ce téléphone.', 'Tippe auf „{import}“ und wähle Musikdateien auf diesem Telefon.', 'Tocca {import} e scegli i file musicali su questo telefono.', 'Toque em {import} e escolha os arquivos de música deste telefone.', 'Нажмите «{import}» и выберите музыкальные файлы на этом телефоне.', '「{import}」を押して、この端末の音楽ファイルを選んでください。', 'اضغط «{import}» واختر ملفات الموسيقى من هذا الهاتف.'],
  // Moving a song.
  ['playlist.moved', 'Song moved', 'השיר הוזז', 'Canción movida', 'Morceau déplacé', 'Song verschoben', 'Brano spostato', 'Música movida', 'Трек перемещён', '曲を移動しました', 'تم نقل الأغنية'],
  ['playlist.holdHint', 'You can also hold a song in the list and drag it.', 'אפשר גם להחזיק שיר ברשימה ולגרור אותו.', 'También puedes mantener pulsada una canción de la lista y arrastrarla.', 'Vous pouvez aussi maintenir un morceau dans la liste et le faire glisser.', 'Du kannst einen Song in der Liste auch gedrückt halten und ziehen.', 'Puoi anche tenere premuto un brano nell’elenco e trascinarlo.', 'Você também pode segurar uma música na lista e arrastá-la.', 'Можно также удерживать трек в списке и перетащить его.', 'リストの曲を長押しして、ドラッグすることもできます。', 'يمكنك أيضًا الضغط مطولًا على أغنية في القائمة وسحبها.'],
  // Hearing one song from its menu.
  ['playlist.listen', 'Listen', 'השמעה', 'Escuchar', 'Écouter', 'Anhören', 'Ascolta', 'Ouvir', 'Прослушать', '試聴', 'استماع'],
  ['playlist.stopListening', 'Stop', 'עצירה', 'Detener', 'Arrêter', 'Stoppen', 'Ferma', 'Parar', 'Остановить', '停止', 'إيقاف'],
  // The welcome: for someone who comes with a backup instead of songs.
  ['playlist.haveBackup', 'I have a backup', 'יש לי גיבוי', 'Tengo una copia de seguridad', 'J’ai une sauvegarde', 'Ich habe eine Sicherung', 'Ho un backup', 'Tenho um backup', 'У меня есть резервная копия', 'バックアップがあります', 'لدي نسخة احتياطية'],
] as const satisfies readonly (readonly [string, string, string, string, string, string, string, string, string, string, string])[]

type Key = typeof copy[number][0]
type Catalogue = Record<Key, string>
const locales = ['en', 'he', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'ar'] as const satisfies readonly AppLocale[]
export const playlistEnglish = Object.fromEntries(copy.map((row) => [row[0], row[1]])) as Catalogue
export const playlistTranslations = Object.fromEntries(locales.slice(1).map((locale, index) => [locale, Object.fromEntries(copy.map((row) => [row[0], row[index + 2]]))])) as Record<Exclude<AppLocale, 'en'>, Catalogue>
