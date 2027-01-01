# BycS Messenger

Inoffizieller deutschsprachiger Webclient für das iPad (und ggf. Windows). Die Startseite öffnet den Live-Client mit dem Matrix-JavaScript-SDK und dessen Rust-Verschlüsselung.

## Warum dieser Client?

- Eigene Tippanzeige ausschalten
- Lesebestätigungen im Chat ändern oder ausschalten
- Mit 180 Extra-Emojis reagieren (für Nutzer des offiziellen Clients sichtbar, aber nicht selbst nutzbar)
- Geheime Nachrichten in beliebige Chats schreiben (nur für Personen mit demselben Schlüssel und diesem Client lesbar)
- Gelöschte Nachrichten weiterhin sehen (nur wenn du das Original angesehen hast)
- Custom Themes
- Nametags und Farben für beliebige Personen zuweisbar(nur für sich selber sichtbar)
- Text- und Uploadlimits umgehen
- Individuelle Push-Mitteilungen bei beliebigen Ereignissen (z. B. wenn Max Mustermann schreibt)
- Keine nervigen PIN- oder Biometriesperren
- Geplante Nachrichten verschicken
- 100 % Open Source

## Ausprobieren

Der Client ist direkt im Browser über [GitHub Pages](https://nottw1st.github.io/Bycs-Messenger-but-better/) erreichbar.

[Release Notes](CHANGELOG.md) findest du auch im Client unter **Einstellungen → Hilfe**.

**Was ist neu?** öffnet sich beim ersten Start nach einem Update. Mit **Weiter** oder Escape bestätigst du die Anzeige für diesen Browser. Die GitHub-Pages-Version erkennt Updates am veröffentlichten Commit, der lokale Client an der Paketversion. Der Bildschirm liest den obersten Versionsabschnitt aus [CHANGELOG.md](CHANGELOG.md).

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

### Gerät bestätigen

Melde dich zuerst über die ByCS-Anmeldeseite an. Wenn dein Gerät noch nicht verifiziert ist, wählst du anschließend eine Methode.

- **Emojis vergleichen** – Nimm die Anfrage auf einem bereits verifizierten Gerät an. Bestätige nur, wenn die Reihenfolge auf beiden Geräten übereinstimmt.
- **QR-Code anzeigen** – Scanne den Code mit deinem verifizierten Gerät. Falls es keinen QR-Code unterstützt, kannst du zum Emoji-Vergleich wechseln.
- **4-Wort-Schlüssel** – Ohne zweites Gerät kannst du die vier Wörter aus deiner ByCS-Einrichtung eingeben. Die Chats öffnen sich erst nach bestätigter Geräteverifizierung.

Gib die vier Wörter mit Leerzeichen in der ursprünglichen Reihenfolge ein. Die App speichert die Eingabe nicht. Das Matrix-SDK benötigt die bereits eingerichteten, mit der Passphrase geschützten Schlüssel für die Quersignierung. Sind diese nicht verfügbar, wähle eine andere Methode. Der Client setzt keine Kontoschlüssel zurück.

Wenn du ByCS Messenger zum allerersten Mal nutzt, schließe die [Ersteinrichtung im offiziellen Messenger](https://www.bycs.de/hilfe-und-tutorials/messenger/sich-mit-dem-4-wort-schluessel-verifizieren/index.html) ab. Die [ByCS-Anleitung zum Gerätevergleich](https://www.bycs.de/hilfe-und-tutorials/messenger/quersignierung-einrichten/index.html) erklärt die Schritte auf dem zweiten Gerät.

Der Client aktualisiert vor der Anfrage die öffentlichen Schlüssel des Kontos. Die Chatliste öffnet sich erst nach bestätigter Quersignierung des eigenen Geräts. Räume mit gesetzter Raum-PIN bleiben ausgeblendet. Das Senden ist auf verschlüsselte Räume mit Schreibberechtigung beschränkt.

Der Produktionsbuild und die Weiterleitung bis zur offiziellen ByCS-Anmeldemaske wurden geprüft. Der Test der Rückkehr aus dem Login, des Gerätevergleichs und einer verschlüsselten Nachricht zwischen zwei Geräten steht aus.

## Start und lokaler Verlauf

Der erste Abgleich fragt pro Chat ein aktuelles Ereignis für die Vorschau an. Öffnest du einen Chat, lädt der Client den Verlauf in Abschnitten von bis zu 40 Ereignissen. Beim Scrollen nach oben zeigt er zuerst schon geladene Abschnitte an. Falls der Start länger als 15 Sekunden dauert, erscheint **Erneut verbinden**.

**Gelöschte Nachrichten** bleiben mit dem Hinweis „Nachricht gelöscht“ sichtbar, wenn der Tab den Text vor der Löschung entschlüsselt hat. Das gilt auch für deine Nachrichten auf Geräten anderer Nutzer dieses Clients. Ohne Gerätespeicher endet diese Anzeige beim Neuladen. Spoiler bleiben verdeckt und geschützte Texte verschwinden beim Sperren des Passwortchats.

### Verlauf auf diesem Gerät behalten

Mit **Auf diesem persönlichen Gerät angemeldet bleiben** startet der zusätzliche Speicher automatisch, auch bei bereits gespeicherten Anmeldungen. Ohne diese Option bleibt er aus. Unter **Einstellungen → Sicherheit → Verlauf auf diesem Gerät behalten** kannst du ihn ausschalten. Diese Wahl bleibt für die gespeicherte Sitzung auch nach einem Neustart erhalten.

Der Client speichert den letzten lesbaren Text geladener Nachrichten aus verschlüsselten Chats, Zeitstempel, bekannte Reaktionszahlen und abgerufene Profilbilder. Er lädt dafür keine zusätzlichen Chats herunter. Nach einem Neustart kann er einen gespeicherten Text wieder anzeigen, wenn ByCS die zugehörige gelöschte Nachricht im Verlauf liefert. Ohne zuvor gespeicherten Text bleibt nur der Hinweis. Der Passwortchat ist ausgenommen.

Die Kopien liegen mit AES-GCM verschlüsselt in IndexedDB. Der Browser speichert den nicht exportierbaren Schlüssel im selben Profil. Wer deine angemeldete Sitzung benutzt, kann die Texte lesen. Raum-, Nachrichten- und Medien-IDs können lokal lesbar sein. Beim Austritt aus einem Chat entfernt der Client dessen gespeicherte Texte. Ausschalten oder Abmelden löscht den zusätzlichen Speicher einschließlich Schlüssel. Auch der Browser kann Daten bei Platzmangel entfernen.

### Normaler Verlaufsspeicher

Mit **Auf diesem persönlichen Gerät angemeldet bleiben** speichert der Matrix-Client den letzten Abgleich einschließlich Raumdaten in IndexedDB. Der zusätzliche Verlaufsspeicher hält ältere Abschnitte des Hauptchats im Matrix-Format vor. Verschlüsselte Texte bleiben dabei verschlüsselt. Metadaten wie Raum- und Absender-IDs können lokal lesbar sein. Nutze diese Option nur auf deinem eigenen Gerät.

Die Daten sind nach Konto, Gerät und Webadresse getrennt. Zum Öffnen braucht der Client weiterhin eine Verbindung zu ByCS und ein verifiziertes Gerät. Bei einer Löschung, einer Lücke im Verlauf oder geänderten Abrufpositionen kann er Abschnitte erneut vom Server anfordern. **Abmelden** entfernt den lokalen Verlaufsspeicher. Wenn der Browser gespeicherte Daten löscht oder den Speicher begrenzt, lädt der Client wieder vom Server.

## Eigene Chats erstellen

Wähle nach der Geräteverifizierung **Chats → Neuer Chat**. Die Vorschläge stammen aus deinen sichtbaren Chats. Ab zwei Zeichen geht deine Suche auch an das ByCS-Verzeichnis. Prüfe bei gleichen Namen die Messenger-ID. Durch Antippen kannst du Personen hinzufügen und wieder entfernen.

- **Eine Person** – Wenn bereits ein passender verschlüsselter Direktchat bekannt ist, öffnet **Chat öffnen** diesen Raum. Sonst verschickt **Chat starten** eine Einladung.
- **Mehrere Personen** – Gib der privaten Gruppe einen Namen und bestätige mit **Gruppe erstellen**.

Der Client fordert private Matrix-Räume mit aktivierter Ende-zu-Ende-Verschlüsselung an. Die Schule legt fest, wer Chats erstellen und andere einladen darf. Siehe [ByCS-Anleitung für Lernende](https://www.bycs.de/hilfe-und-tutorials/messenger/chats-erstellen-fuer-lernende-desktop-app/index.html). Einladungen können im offiziellen ByCS-Messenger angenommen werden.

## Chat verlassen

Klicke in der Chatliste mit der rechten Maustaste auf den Chat oder halte ihn gedrückt und lasse ohne Ziehen los. Wähle **Chat verlassen**, prüfe den Namen und bestätige den Austritt. Für den Wiedereintritt brauchst du eventuell eine neue Einladung. Wenn du Mitglied bleiben möchtest, wähle im Menü **Chat ausblenden**.

Während ByCS den Austritt verarbeitet, pausieren noch ausstehende Sendungen für diesen Chat. Bei Erfolg werden sie abgebrochen, bei einem abgelehnten Austritt läuft die Planung weiter. Bereits gestartete Sendungen werden nicht zurückgerufen.

## Hinweise zu Schaltflächen

Bleibe mit dem Mauszeiger oder dem Apple Pencil etwa 0,75 Sekunden über einem Chatfilter oder einem Symbol in der Chatleiste. Bewege den Zeiger weg oder drücke **Escape**, um die Erklärung auszublenden. Beim Apple Pencil müssen iPad, Stift und Browser das Schweben über dem Display unterstützen.

## Chats sortieren

Halte einen Chat kurz gedrückt, bis er sich anhebt. Ziehe ihn an die gewünschte Stelle und lasse los. Am oberen und unteren Rand scrollt die Liste mit. Mit der Tastatur verschiebst du einen fokussierten Chat mit **Alt + ↑/↓**. Angeheftete Chats bleiben in ihrem eigenen Bereich.

Die manuelle Reihenfolge gilt für dein Konto in diesem Browser. Neue Chats erscheinen oben. Halte einen Chat und lasse ihn ohne Ziehen los oder öffne das Menü per Rechtsklick. Mit **Nach letzter Aktivität sortieren** stellst du die automatische Reihenfolge wieder her.

## Eingabetaste

Enter sendet mit der externen Tastatur im normalen Chat und im Passwortchat. Shift + Enter fügt einen Zeilenumbruch ein. Bei geöffneter Erwähnungsliste übernimmt Enter zuerst die gewählte Person. Unter **Einstellungen → Bedienung → Eingabetaste** kannst du „Zeilenumbruch“ auswählen. Strg/⌘ + Enter sendet dann weiterhin. „Immer senden“ reagiert zusätzlich auf Zeilenumbrüche der Bildschirmtastatur.

## Erwähnungen, Spoiler und Reaktionen

- **Erwähnen** – Tippe `@` und einen Teil des Namens oder der Messenger-ID. Tippe auf die richtige Person oder wähle sie mit den Pfeiltasten und Enter oder Tab aus. Escape schließt die Liste. Im Entwurf steht die vollständige ID. Der Client erzeugt beim Senden einen Matrix-Link und trägt die Person in `m.mentions.user_ids` ein. Entfernst du die ID aus dem Entwurf, entfällt dieser Ping. Bei einer Antwort wird zusätzlich der ursprüngliche Absender erwähnt, sofern er noch Mitglied ist. Die Empfänger entscheiden über ihre Benachrichtigungen.
- **Eigene Erwähnungen** – Eine blaue Markierung hebt Nachrichten mit deiner ID in den Matrix-Erwähnungen hervor. In der Chatliste zeigt ein @ hervorgehobene ungelesene Nachrichten an.
- **Spoiler** – Markiere Text und wähle **＋ → Spoiler**. Ohne Auswahl wird der ganze Entwurf verdeckt. Wähle die Funktion erneut zum Rückgängigmachen oder tippe in das Feld zum Bearbeiten. Du kannst auch `||Text||` schreiben. In der gesendeten Nachricht deckt ein Tipp den Spoiler auf und ein weiterer verdeckt ihn. Andere Apps erhalten im normalen und formatierten Text nur `[Spoiler]`. Der Originaltext steht im Zusatzfeld `io.github.nottw1st.bycs.spoilers` und ist für alle Empfänger über die Nachrichtendaten zugänglich. Erwähnungen im Spoiler lösen keinen Ping aus. Ältere Matrix-Spoiler bleiben lesbar.
- **Reaktionen** – Öffne an der Nachricht **⋯ → ＋**. Die Schnellauswahl enthält 48 Emojis. Unter **✦ Extras** findest du 180 zusätzliche Reaktionen, davon fünf auch in der Schnellauswahl. Du kannst außerdem ein einzelnes Emoji eingeben.
- **Goldener Stern** – ✦ kennzeichnet Emojis, die im offiziellen Bycs-Messenger Client fehlen. Die Markierung gilt nur für Reaktionen und wird lokal angezeigt. Wer dasselbe Emoji über einen anderen Client senden kann, kann es ebenfalls verwenden. Die Emojis werden Usern des normalen Bycs-Messenger Client, ganz normal angezeigt, doch selber können sie damit nicht reagieren(außer jemand anderes hat damit schon auf der Nachricht reagiert, da sie dann einfach auf die Reaktion drücken können).
- **Wer hat wie reagiert?** – Tippe auf ein Emoji unter der Nachricht, um die zugehörigen Namen zu sehen. Über **Alle** oder **⋯ → Reaktionen anzeigen** siehst du alle Emojis pro Person. Die Messenger-ID hilft bei gleichen Namen. Die Liste lädt weitere Reaktionen bei Bedarf nach. Erst der separate Button für das ausgewählte Emoji fügt deine Reaktion hinzu oder entfernt sie.

Der Vergleich basiert auf der abgebildeten ByCS-Auswahl und den Unicode-Listen für [Emoji 12.1](https://www.unicode.org/Public/emoji/12.1/emoji-test.txt) und [Emoji 17.0](https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt). Er berücksichtigt auch die vier einzeln fehlenden Symbole ♀️, ♂️, ⚕️ und 🇺🇳. Die deutschen Bezeichnungen stammen aus [Unicode CLDR 48](https://github.com/unicode-org/cldr/tree/release-48/common/annotations). [Unicode-Lizenz](public/unicode-license.txt)

## Statistik und Profilbilder

Über das Balkensymbol im Chat oder Thread siehst du die Statistik deiner geladenen Nachrichten. Unter **⋯ → Nachrichtenstatistik** findest du die sichtbaren Lesebestätigungen und erhaltenen Reaktionen einer einzelnen eigenen Nachricht. Die Prozentzahl bezieht sich auf die aktuell beigetretenen anderen Mitglieder. Private Lesebestätigungen und wiederholte Aufrufe lassen sich nicht zählen.

Unter **Einstellungen → Konto** kannst du ein GIF auswählen, die Vorschau ansehen und es als Profilbild übernehmen, sofern der Server es erlaubt. Der Client lädt Profilbilder bis 10 MiB über den Matrix-Server. Falls das Bild fehlt oder nicht geladen werden kann, bleiben die Initialen sichtbar. Andere Apps zeigen eventuell nur ein Standbild.

## Passwortchat

1. Öffnet mit diesem Client denselben verschlüsselten Chat. Tippt im Hauptverlauf auf das **Schloss** neben dem Plus.
2. Vereinbart außerhalb von ByCS ein eigenes, zufälliges Passwort mit mindestens 16 Zeichen. Mit **Passwort erzeugen** könnt ihr eines erstellen. Gebt es nur an die gewünschten Personen weiter. Verwendet dafür nie das Schulpasswort oder den ByCS-Wiederherstellungsschlüssel.
3. Gebt beide das gleiche Passwort ein und tippt auf **Öffnen**. Mit **×** kehrt ihr zum Chat zurück. Die passenden Texte erscheinen automatisch im Verlauf. Das Schloss ist zunächst aus.
4. Tippt auf das **Schloss**. Leuchtet es blau, sendet die Chatleiste mit Passwort. Tippt erneut, um wieder an alle zu schreiben. Normaler und geschützter Entwurf bleiben getrennt.
5. Haltet das Schloss gedrückt oder nutzt Umschalt + Klick, um den Passwortchat erneut zu öffnen. Dort schreibt ihr immer mit Passwort und könnt über **Passwort wechseln** einen anderen Schlüssel eingeben. **Sperren**, ein Passwortwechsel oder ein Chatwechsel verwerfen den geschützten Entwurf und Schlüssel. Es gibt keine Passwortwiederherstellung.

Der Passwortchat zeigt passende Texte aus dem geladenen Raumverlauf. Mit **Ältere Nachrichten laden** könnt ihr weiter zurückgehen. Falls keine der vorhandenen geschützten Nachrichten zum Passwort passt, prüft zuerst die Eingabe. **Mit diesem Passwort neu beginnen** startet bewusst einen getrennten Austausch. Das ändert die Passwörter alter Nachrichten nicht. Ohne vorhandene Nachrichten kann der Client Tippfehler nicht erkennen.

**Was andere mitbekommen können** – Alle Raumteilnehmer erhalten verschlüsselte Daten. Absender, Zeit und Aktivität können erkennbar sein. Andere Apps können einen Hinweis, einen Zähler oder eine Benachrichtigung anzeigen. Verwendet einen eigenen Raum nur mit den Beteiligten, wenn schon die Existenz der Unterhaltung privat bleiben soll. Wer die Daten und das Passwort besitzt, kann die Texte auch mit anderer kompatibler Software lesen oder weitergeben.

Der Client verwendet für reine Textnachrichten den [eigenen Matrix-Ereignistyp](https://spec.matrix.org/latest/client-server-api/#types-of-room-events) `io.github.nottw1st.bycs.password_message`. Vor der regulären Matrix-Verschlüsselung schützt [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey) den Text mit AES-256-GCM. Pro Öffnung und schreibendem Gerät wird ein Schlüssel mit PBKDF2-SHA-256 (600.000 Durchläufe, 16 zufällige Bytes Salt) abgeleitet. Pro Nachricht verwendet der Client einen neuen zufälligen 12-Byte-IV. Raum, Absender, Version und Ereignistyp sind an die Nachricht gebunden. Passwort und Klartext gelangen weder in den Matrix-Nachrichtentext noch in Zitate oder die Vorschau. Das Feld sendet keine Tippanzeige und keine @-Pings. Ein Fehler löst keinen Ersatzversand über den normalen Chat aus.

## Privatsphäre und Versand

Unter **Einstellungen → Mitteilungen → Benachrichtigung beim Tippen** wählst du eine Person und gestaltest die Blase mit Text, Farbe, Position und Dauer. Die Platzhalter `{Name}` und `{Chat}` zeigen Person und Chat an. Wähle **Aus**, um die Hinweise zu deaktivieren.

Der geöffnete Client reagiert nur auf empfangene Tippanzeigen in sichtbaren, beigetretenen Chats. Versteckte und PIN-geschützte Räume sind ausgeschlossen. Es gibt höchstens einen Hinweis alle 15 Sekunden. Die Einstellungen bleiben pro Konto im Browser. Der Client führt keinen Tippverlauf. Bei inaktivem Tab sind optional Systemmeldungen möglich, sofern der Browser sie unterstützt und du zustimmst. Ihr Aussehen bestimmt das Betriebssystem.

Tippe auf die **zwei Haken** neben dem Sendepfeil oder öffne **Einstellungen → Bedienung → Lesebestätigungen senden**. „Für andere sichtbar“ teilt den Lesestand mit den anderen im Chat. „Privater Lesestatus“ synchronisiert ihn über den Server nur für dich. „Aus“ sendet keinen Lesestand. Dadurch können Ungelesen-Zähler stehen bleiben. Die Auswahl gilt für alle Chats in diesem Browser. Andere angemeldete Geräte und bereits gesendete Bestätigungen bleiben unverändert. Die eigene Tippanzeige lässt sich unter **Bedienung** separat ausschalten.

Schreibe im Chat einen Text und öffne **＋** neben dem Eingabefeld.

- **Später senden** plant den Text für die gewählte Ortszeit. Der Postausgang unter der Chatliste zeigt die Planung und erlaubt den Abbruch. Die Planung bleibt nur im Arbeitsspeicher dieses Tabs. Lass ihn angemeldet, geöffnet und online. Neuladen und Schließen löschen die Planung. Geräte im Ruhezustand können erst nach dem Aufwachen senden. Prüfe bei einem Fehler den Chat, bevor du den Text erneut sendest.
- **Zwei Chats** zeigt den ersten Entwurf und erlaubt einen zweiten Text für einen anderen Chat. Die beiden Sendevorgänge starten parallel. Der erste behält seinen Thread oder Antwortbezug, der zweite geht in den Hauptverlauf des gewählten Chats. Beide Ergebnisse erscheinen einzeln. Wer in beiden Chats ist, kann beide Texte sehen.

Für beide Funktionen gelten die Schreib- und Verschlüsselungsprüfungen des Clients. Der zweite Chat darf außerdem nicht versteckt sein. Mit `npm test` lassen sich die Tests der Versandlogik ohne Schulkonto ausführen.

## Lizenz & Disclaimer

Der Quellcode steht unter der [GNU Affero General Public License v3.0](LICENSE).
Der Liquid Glas Effekt basiert auf [Liquid-Glas-Navigation](https://github.com/nottw1st/liquid-glass-navigation).
Die Flaggen verwenden [Twemoji](https://github.com/twitter/twemoji) von Twitter, Inc. und weiteren Mitwirkenden ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). [Mozilla](https://github.com/mozilla/twemoji-colr) hat die Grafiken in eine Farbschrift umgewandelt und [TalkJS](https://github.com/talkjs/country-flag-emoji-polyfill) hat daraus die Flaggen-Schrift erstellt.
Für Abhängigkeiten gelten deren jeweilige Lizenzen. Das ByCS-Logo und die daraus abgeleiteten App-Icons unterliegen den Rechten ihrer jeweiligen Rechteinhaber.
Texte 100% Ai generated
