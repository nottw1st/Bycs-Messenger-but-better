# BycS Messenger

Inoffizieller deutschsprachiger Webclient für das iPad (und ggf. Windows). Die Startseite öffnet den Live-Client mit dem Matrix-JavaScript-SDK und dessen Rust-Verschlüsselung.

## Ausprobieren

Der Client ist direkt im Browser über [GitHub Pages](https://nottw1st.github.io/Bycs-Messenger-but-better/) erreichbar.

## Lokal starten

Mit Node.js 24 im Projektordner:

```sh
npm ci
npm run build
python -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Öffne `http://127.0.0.1:4173/`. Für das iPad muss der Inhalt von `dist/` auf einem vom Gerät erreichbaren HTTPS-Webserver liegen.

## Anbindung an ByCS

Der Live-Client startet den angebotenen Matrix-SSO-Flow. Nach der Rückkehr zur selben Adresse tauscht er das einmalige Login-Token gegen eine Sitzung ein. Mit „Auf diesem persönlichen Gerät angemeldet bleiben“ speichert der Browser die Sitzung über das Schließen des Tabs hinaus. Die Kryptodaten liegen gerätespezifisch in IndexedDB. Zum Beenden im Live-Client „Abmelden“ wählen.

Localhost und GitHub Pages haben getrennte Browserspeicher. Beim ersten Anmelden unter der veröffentlichten Adresse ist daher eine eigene Geräteverifizierung erforderlich.

Zur Gerätebestätigung mit einem bereits verifizierten Gerät die Zeichenfolge vergleichen. Der Client zeigt beigetretene Chats nach der Verifizierung an. Räume mit gesetzter Raum-PIN bleiben ausgeblendet. Das Senden ist auf verschlüsselte Räume mit Schreibberechtigung beschränkt.

Der Produktionsbuild und die Weiterleitung bis zur offiziellen ByCS-Anmeldemaske wurden geprüft. Der Test der Rückkehr aus dem Login, des Gerätevergleichs und einer verschlüsselten Nachricht zwischen zwei Geräten steht aus.

## Chats sortieren

Halte einen Chat kurz gedrückt, bis er sich anhebt. Ziehe ihn an die gewünschte Stelle und lasse los. Am oberen und unteren Rand scrollt die Liste mit. Mit der Tastatur verschiebst du einen fokussierten Chat mit **Alt + ↑/↓**. Angeheftete Chats bleiben in ihrem eigenen Bereich.

Die manuelle Reihenfolge gilt für dein Konto in diesem Browser. Neue Chats erscheinen oben. Halte einen Chat und lasse ihn ohne Ziehen los oder öffne das Menü per Rechtsklick. Mit **Nach letzter Aktivität sortieren** stellst du die automatische Reihenfolge wieder her.

## Erwähnungen, Spoiler und Reaktionen

- **Erwähnen** – Tippe `@` und einen Teil des Namens oder der Messenger-ID. Tippe auf die richtige Person oder wähle sie mit den Pfeiltasten und Enter oder Tab aus. Escape schließt die Liste. Im Entwurf steht die vollständige ID. Der Client erzeugt beim Senden einen Matrix-Link und trägt die Person in `m.mentions.user_ids` ein. Entfernst du die ID aus dem Entwurf, entfällt dieser Ping. Bei einer Antwort wird zusätzlich der ursprüngliche Absender erwähnt, sofern er noch Mitglied ist. Die Empfänger entscheiden über ihre Benachrichtigungen.
- **Eigene Erwähnungen** – Eine blaue Markierung hebt Nachrichten mit deiner ID in den Matrix-Erwähnungen hervor. In der Chatliste zeigt ein @ hervorgehobene ungelesene Nachrichten an.
- **Glitch-Spoiler** – Markiere Text und tippe auf das durchgestrichene Auge. Ohne Auswahl wird die ganze Nachricht markiert. Du kannst auch `||Text||` schreiben. Tippe auf den verdeckten Text, um ihn zu lesen oder wieder zu verbergen. Der Client nutzt das Matrix-Spoilerformat. Das ist ein visueller Effekt. Andere Apps können Spoiler anders darstellen oder nur den Platzhalter anzeigen.
- **Reaktionen** – Öffne an der Nachricht **⋯ → ＋**. Du kannst aus 48 Emojis wählen oder ein anderes Unicode-Emoji eingeben.

## Statistik und Profilbilder

Über das Balkensymbol im Chat oder Thread siehst du die Statistik deiner geladenen Nachrichten. Unter **⋯ → Nachrichtenstatistik** findest du die sichtbaren Lesebestätigungen und erhaltenen Reaktionen einer einzelnen eigenen Nachricht. Die Prozentzahl bezieht sich auf die aktuell beigetretenen anderen Mitglieder. Private Lesebestätigungen und wiederholte Aufrufe lassen sich nicht zählen.

Unter **Einstellungen → Konto** kannst du ein GIF auswählen, die Vorschau ansehen und es als Profilbild übernehmen, sofern der Server es erlaubt. Der Client lädt Profilbilder bis 10 MiB über den Matrix-Server. Falls das Bild fehlt oder nicht geladen werden kann, bleiben die Initialen sichtbar. Andere Apps zeigen eventuell nur ein Standbild.

## Privatsphäre und Versand

Unter **Einstellungen → Mitteilungen → Benachrichtigung beim Tippen** wählst du eine Person und gestaltest die Blase mit Text, Farbe, Position und Dauer. Die Platzhalter `{Name}` und `{Chat}` zeigen Person und Chat an. Wähle **Aus**, um die Hinweise zu deaktivieren.

Der geöffnete Client reagiert nur auf empfangene Tippanzeigen in sichtbaren, beigetretenen Chats. Versteckte und PIN-geschützte Räume sind ausgeschlossen. Es gibt höchstens einen Hinweis alle 15 Sekunden. Die Einstellungen bleiben pro Konto im Browser. Der Client führt keinen Tippverlauf. Bei inaktivem Tab sind optional Systemmeldungen möglich, sofern der Browser sie unterstützt und du zustimmst. Ihr Aussehen bestimmt das Betriebssystem.

Unter **Einstellungen → Bedienung** kannst du die eigene Tippanzeige und Lesebestätigungen unabhängig voneinander ausschalten. „Privater Lesestatus“ synchronisiert deinen Lesestand mit dem Server. „Aus“ sendet auch diesen Lesestand nicht. Dadurch können Ungelesen-Zähler stehen bleiben. Die Einstellungen gelten in diesem Browser. Andere angemeldete Geräte und bereits gesendete Bestätigungen bleiben unverändert.

Schreibe im Chat einen Text und öffne **＋** neben dem Eingabefeld.

- **Später senden** plant den Text für die gewählte Ortszeit. Der Postausgang unter der Chatliste zeigt die Planung und erlaubt den Abbruch. Die Planung bleibt nur im Arbeitsspeicher dieses Tabs. Lass ihn angemeldet, geöffnet und online. Neuladen und Schließen löschen die Planung. Geräte im Ruhezustand können erst nach dem Aufwachen senden. Prüfe bei einem Fehler den Chat, bevor du den Text erneut sendest.
- **Zwei Chats** zeigt den ersten Entwurf und erlaubt einen zweiten Text für einen anderen Chat. Die beiden Sendevorgänge starten parallel. Der erste behält seinen Thread oder Antwortbezug, der zweite geht in den Hauptverlauf des gewählten Chats. Beide Ergebnisse erscheinen einzeln. Wer in beiden Chats ist, kann beide Texte sehen.

Für beide Funktionen gelten die Schreib- und Verschlüsselungsprüfungen des Clients. Der zweite Chat darf außerdem nicht versteckt sein. Mit `npm test` lassen sich die Tests der Versandlogik ohne Schulkonto ausführen.

## Lizenz

Der Quellcode steht unter der [GNU Affero General Public License v3.0](LICENSE).
Die Glaslinse und ihre Gesten basieren auf [Untis-Pro](https://github.com/nottw1st/Untis-Pro/tree/9ad2f27).
Die Flaggen verwenden [Twemoji](https://github.com/twitter/twemoji) von Twitter, Inc. und weiteren Mitwirkenden ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). [Mozilla](https://github.com/mozilla/twemoji-colr) hat die Grafiken in eine Farbschrift umgewandelt und [TalkJS](https://github.com/talkjs/country-flag-emoji-polyfill) hat daraus die Flaggen-Schrift erstellt.
Für Abhängigkeiten gelten deren jeweilige Lizenzen. Das ByCS-Logo und die daraus abgeleiteten App-Icons unterliegen den Rechten ihrer jeweiligen Rechteinhaber.
