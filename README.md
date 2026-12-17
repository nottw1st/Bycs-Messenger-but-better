# custom bycs messanger client

Inoffizieller deutschsprachiger Webclient für das iPad. Die Startseite enthält eine lokale Demo. „Mit ByCS verbinden“ öffnet den experimentellen Live-Client mit dem Matrix-JavaScript-SDK und dessen Rust-Verschlüsselung.

## Ausprobieren

Mit Node.js 24 im Projektordner:

```sh
npm ci
npm run build
python -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Öffne `http://127.0.0.1:4173/live.html`. Für das iPad muss der Inhalt von `dist/` auf einem vom Gerät erreichbaren HTTPS-Webserver liegen. Die lokale Demo in `index.html` lässt sich auch direkt als Datei öffnen.

## Verhalten prüfen

- Die Projektgruppe Bio startet mit einer ungelesenen Nachricht. Öffne den Chat. Sobald die Nachricht sichtbar ist, verschwinden die Zahl am Chat und der Zähler im Seitentitel. Lade die Seite neu, um die gespeicherte Leseposition zu prüfen.
- Ein grauer Haken bedeutet in der Demo lokal gesendet. Zwei blaue Haken im Beispielverlauf stehen für eine Lesebestätigung. Neu geschriebene Nachrichten bleiben grau.
- Im Klassenchat tragen Nachrichten von Frau Weber das Tag Chat-Admin. Im schmalen Fenster öffnet ein Tipp auf einen Chat den Verlauf. Der Zurück-Pfeil führt wieder zur Liste.
- Bei unterstützter App-Badge-API aktualisiert die Demo ihr eigenes Symbol. Das Symbol der offiziellen ByCS-App wird vom offiziellen Client verwaltet.

## Anbindung an ByCS

Der Live-Client startet den angebotenen Matrix-SSO-Flow. Nach der Rückkehr zur selben Adresse tauscht er das einmalige Login-Token gegen eine Sitzung ein. Mit „Auf diesem persönlichen Gerät angemeldet bleiben“ speichert der Browser die Sitzung über das Schließen des Tabs hinaus. Die Kryptodaten liegen gerätespezifisch in IndexedDB. Zum Beenden im Live-Client „Abmelden“ wählen.

Localhost und GitHub Pages haben getrennte Browserspeicher. Beim ersten Anmelden unter der veröffentlichten Adresse ist daher eine eigene Geräteverifizierung erforderlich.

Zur Gerätebestätigung mit einem bereits verifizierten Gerät die Zeichenfolge vergleichen. Der Client zeigt beigetretene Chats nach der Verifizierung an. Räume mit gesetzter Raum-PIN bleiben ausgeblendet. Das Senden ist auf verschlüsselte Räume mit Schreibberechtigung beschränkt.

Der Produktionsbuild und die Weiterleitung bis zur offiziellen ByCS-Anmeldemaske wurden geprüft. Der Test der Rückkehr aus dem Login, des Gerätevergleichs und einer verschlüsselten Nachricht zwischen zwei Geräten steht aus. Die Demo speichert ausschließlich ihren eigenen Beispielverlauf.
