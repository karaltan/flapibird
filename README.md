# SonarFlap — Ultrasonic Sensor Flappy Bird

Ultrasonik mesafe sensörü (sanal HC-SR04 düzeneği, webcam el takibi veya gerçek USB Arduino HC-SR04 sensörü) ile elinizi farklı mesafelerde hareket ettirerek oynanan Flappy Bird oyunu.

## GitHub Pages ile Yayınlama

1. Projeyi GitHub deponuza (`main` veya `master` dalına) push edin.
2. GitHub deponuzda **Settings → Pages** bölümüne gidin.
3. **Build and deployment → Source** seçeneğini **GitHub Actions** olarak seçin.
4. `.github/workflows/deploy.yml` iş akışı otomatik olarak çalışır ve `dist/` çıktısını `https://<kullanici-adi>.github.io/<repo-adi>/` adresinde yayınlar.

> Not: Webcam el takibi ve Web Serial (USB HC-SR04) özellikleri HTTPS gerektirir; GitHub Pages varsayılan olarak HTTPS sağladığı için her ikisi de doğrudan çalışır.

## Yerel Geliştirme

```bash
npm install
npm run dev
```
