# Release Notes

## 1.1.1 · Was ist neu? · 27.–29. Dezember 2026

### 29. Dezember

- **Passwortchat** – Öffnet das Schloss neben dem Plus und gebt dasselbe Passwort ein. Andere im Raum können die Aktivität bemerken.
- **Erwähnungen** – Tippe @ und wähle eine Person aus. Eigene Erwähnungen erkennst du an der blauen Markierung.
- **Reaktionen und Spoiler** – Wähle aus 48 Emojis oder gib ein eigenes ein. Das Augensymbol verdeckt Text bis zum Antippen.
- **GIFs und Statistik** – Nutze ein GIF als Profilbild. Das Balkensymbol zeigt Reaktionen und sichtbare Lesebestätigungen.
- **Update-Übersicht** – Nach jedem Update erscheint dieser Überblick einmal. Du findest ihn auch unter Einstellungen → Hilfe.

### 28. Dezember

- **Privatsphäre** – Stelle deine Tippanzeige und Lesebestätigungen unabhängig voneinander ein.
- **Versandoptionen** – Plane über das Plus eine Nachricht oder sende zwei unterschiedliche Texte an zwei getrennte Chats.
- **Tippbenachrichtigungen** – Wähle eine Person und passe Text, Farbe, Position und Dauer des Hinweises an.
- **Chatliste und Glasoptik** – Halte einen Chat gedrückt und ziehe ihn an seine neue Position. Das Zahnrad hat jetzt den Glaseffekt der Filterleiste.

## 1.1.0 · Passwortchat und Erwähnungen · 29. Dezember 2026

### Neu

- **Passwortchat** – Öffnet im selben verschlüsselten Raum das Schloss neben dem Plus. Vereinbart außerhalb von ByCS ein eigenes Passwort mit mindestens 16 Zeichen oder lasst eines erzeugen. Gebt es auf beiden Geräten ein und schreibt im geschützten Fenster. Beim Schließen werden Schlüssel und Entwurf verworfen.
- **Erwähnungen** – Tippe `@`, filtere nach Namen oder Messenger-ID und wähle eine Person aus. Der Client verschickt eine Matrix-Erwähnung und hebt eingehende Erwähnungen hervor.
- **Reaktionen und Spoiler** – 48 Emojis stehen direkt zur Auswahl. Weitere Unicode-Emojis kannst du eingeben. Das durchgestrichene Auge verdeckt Text bis zum Antippen.
- **Statistik** – Das Balkensymbol zeigt Lesebestätigungen und Reaktionen für geladene eigene Nachrichten. Unter **⋯ → Nachrichtenstatistik** findest du die einzelnen Werte.
- **GIF-Profilbilder** – Unter **Einstellungen → Konto** kannst du ein GIF bis 10 MiB vor dem Speichern ansehen.

### Verbessert

- Entfernte Erwähnungen lösen keinen Ping aus. Beim geplanten Versand prüft der Client die aktuelle Raummitgliedschaft erneut.
- Fehlgeschlagene Profilbildabrufe können nach einer Minute erneut versucht werden. Beschädigte und zu große Bilder werden vor dem Hochladen abgewiesen.

### Grenzen und Teststand

- Alle Raumteilnehmer erhalten die zusätzlich verschlüsselten Daten. Andere Apps können Aktivität oder Benachrichtigungen anzeigen. Wer die Daten und das Passwort hat, kann den Text lesen. Ein verlorenes Passwort lässt sich nicht zurücksetzen.
- Der Passwortchat unterstützt reinen Text im Hauptverlauf. Er sendet keine Tippanzeige und keine Erwähnungen. Normale Nachrichten bleiben getrennt.
- GIFs, Spoiler und Benachrichtigungen hängen von der jeweiligen App und den Einstellungen ab. Die Statistik zählt keine Aufrufe.
- 21 automatisierte Tests sowie Browserprüfungen in Chromium, Firefox und WebKit mit simulierten Konten. Der Test mit zwei echten ByCS-Konten steht noch aus.

[Webclient öffnen](https://nottw1st.github.io/Bycs-Messenger-but-better/) · [Anleitung](https://github.com/nottw1st/Bycs-Messenger-but-better#passwortchat)
