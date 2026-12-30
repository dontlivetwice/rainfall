# Rainfall

A browser-only dashboard for Ambient Weather. Publish the files under `dist/` as a static site. For a local preview use `node preview.js` and open http://127.0.0.1:8790/. Run `node --test` on Node 22 or later. There are no third-party dependencies.

Choose **Connect station** and enter an API key and application key from https://ambientweather.net/account. The browser sends them directly to https://api.ambientweather.net/v1/devices. By default they are kept in session storage. Remembering them uses unencrypted local storage. Station readings remain in that browser until replaced or cleared. Disconnect clears the current tab's credentials and this site's saved keys and readings.

The browser polls the station about every 20 seconds while running. The current value is the latest reported rate, independent of the selected time range. Every five minutes, Rainfall checks the station archive. Rainfall loads the past week in pages of up to 288 samples and retrieves older readings on demand for the 30-day view. The initial download can take about 40 seconds. The local cache retains up to 30 days of readings plus the opening counter. The 3D, 7D and 30D views cover rolling periods of 72, 168 and 720 hours.

All charts use completed five-minute intervals in the station time zone. Each intensity bar averages the available rates in the interval, including zero. Peak and average refer to the displayed bars. Missing intervals are excluded. Total rainfall shows the same gauge amount as the accumulation chart for the selected period. The raw CSV export retains the underlying observations.

Accumulation and five-minute amounts use changes in the station's lifetime, yearly, or daily rain counters at interval boundaries. A longer counter difference can contribute to the cumulative amount, but individual bars with missing endpoints are left blank. Totals with incomplete coverage are marked partial. Intensity and accumulation both follow the range selector. When several five-minute readings share one screen pixel the highest is visible. Arrow keys inspect each reading individually.

The totals card is independent of the range selector. Current storm, today, this month, this year and lifetime use the station’s eventrainin, dailyrainin, monthlyrainin, yearlyrainin and totalrainin counters. Lifetime is the accumulation since the station’s last factory reset. Yesterday uses midnight boundaries in the station time zone, falling back to the browser time zone if unavailable. Last 7 days uses the latest completed five-minute boundary and the preceding 168 hours. A dash means the corresponding field or history is unavailable. The current storm value is hidden when the last reading is stale.

See the [Ambient Weather REST API](https://github.com/ambient-weather/api-docs/blob/master/apiary.apib) and [device data fields](https://github.com/ambient-weather/api-docs/blob/master/docs/device-data.md).
