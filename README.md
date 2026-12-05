# SkyBlend — Multi-Source Weather Comparison

A 100% static, zero-dependency weather website designed to run directly on **GitHub Pages** with no backend server or API keys required.

## Weather Sources (Fetched Directly in the Browser)

- **ECMWF IFS** — European Centre for Medium-Range Weather Forecasts (via Open-Meteo)
- **NOAA GFS** — US Global Forecast System (via Open-Meteo)
- **National Weather Service** — Official `api.weather.gov` forecast (US locations)
- **MET Norway** — Norwegian Meteorological Institute model (via Open-Meteo)
- **DWD ICON** — German Weather Service model (via Open-Meteo)

## Deploying to GitHub Pages

1. Initialize git and push this folder to a GitHub repository:
   ```bash
   git init
   git add .
   git commit -m "Initial SkyBlend multi-source weather app"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
2. On GitHub, go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select `main` and `/ (root)`, and click **Save**.
4. Your site will be live at `https://<your-username>.github.io/<repo-name>/`.

## Running Locally

Because the app uses native ES modules, serve it with any static file server (e.g., Python or Node):

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).
