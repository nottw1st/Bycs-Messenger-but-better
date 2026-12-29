# Release Notes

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
