# How accurate is it, and why

## Method
1. Eight points from the viewer towards the setting sun: 0, 25, 50, 100, 150, 200, 300, 400 km. Light that colours a cloud at 8 to 10 km height grazes the ground 320 to 360 km away, so clouds there decide the evening.
2. Seven models from six national weather services, each scored on its own (`scoreModel`): mid and high cloud is the canvas, multiplied by how open the light path is. Low cloud overhead, a full middle layer overhead, dust (AOD), humidity and rain reduce it.
3. The result is the **median of the scores**. Clouds are never averaged between models.
4. The spread between the models is the confidence shown to the user.
5. In the last three hours the clouds are pulled towards the EUMETSAT infrared image.
6. Nothing learns or changes by itself. Ratings are only stored, together with what every model said.

## What was measured (24.12.2026)
Clouds only, against EUMETSAT infrared: 54 days between March and December 2026, 4 places, 8 points each. Infrared shows cold (mid and high) cloud. It says little about low cloud.

| | RMSE of cover (0 to 1) |
|---|---|
| Best single models (UKMO, ECMWF AI) | 0.221 |
| GFS | 0.277 |
| **Median of our seven** | **0.206** |

- GEM (Canada) and CMA (China) were the weakest at ranking cloudy points, and are not used.
- Differences between the remaining models are within the noise, so all have equal weight.
- Weighting models by how well they matched the satellite 4 hours earlier: **no gain**, not used.
- Correcting the clouds by the satellite, coefficient fitted on other days: 1 hour before, error down 11% (90% range 7 to 16%); 2 hours, 3%; 4 hours, nothing. `satTrust` follows this.
- The model data was the archived best forecast, not a forecast from a day before. Real errors for tomorrow and later are larger.

Nine months through the full formula (version 1, without dust, humidity and rain): 1 to 3% "ערב נדיר", 13 to 15% "שווה לצאת", about 70% clear and calm. Autumn and winter score higher than summer.

## The colour score against real evenings (26.12.2026)
The first check of the score itself. A fixed west-facing camera in Madison, Wisconsin (images: UW-Madison SSEC/AOS), three pictures an evening (sun 1.2, 2.6 and 4.2 degrees below the horizon), 14 periods spread over April 2025 to December 2026. 130 evenings had all three. Each was rated 1 to 5 by eye in shuffled order, before any forecast was computed. Then the formula was run with the archived clouds, dust, humidity and rain. `research/cam_fit.mjs`, `cam_tune.mjs`, `cam_vm.mjs`.

| | Version 1 | Version 2, periods it was not fitted on |
|---|---|---|
| Rank agreement with the rating (Spearman; 0 none, 1 perfect) | 0.56 (90% range 0.49 to 0.63) | 0.61 |
| Picks the more beautiful of a good and an ordinary evening (0.5 is a coin) | 0.77 | 0.78 |
| Picks the grey one of a grey and an ordinary evening | 0.85 | 0.90 |

- The median of seven beat each of the seven alone (0.14 to 0.55).
- One change was made: a full middle layer overhead now halves the score (`grey` in `scoreModel`). Gain in rank agreement 0.02 to 0.12 (90% range, whole periods resampled). The held-out search preferred an even stronger cut; the middle value was taken.
- Refitting twelve parameters at once did worse on held-out periods (0.58) than this one change. The other weights stay as the physics suggested.
- Average score by rating, version 2: grey 12, calm 41, nice 38, impressive 53, the best 61. The order is right at the ends. Between "calm" and "nice" the formula sees no difference.

**Limits.** One rater (an AI model looking at small pictures), not people on the spot. One inland town in the USA, not Israel: no sea, no desert dust. The weather was the archived best forecast, so a forecast for tomorrow or later is less accurate. This is evidence that the formula ranks evenings, not a percentage to advertise.

A second study was uninformative: 45 dated sunset photos from Commons against the evenings around them gave 0.51, and no single factor beat chance. People photograph the evenings when they travel.

## What was NOT measured
**No check in Israel yet.** Published services report about 59% correct verdicts (Sunsethue, self reported). Our own number will come from the ratings as they arrive. Do not advertise an accuracy figure before that.

Every rating stores the inputs and the score of every model, so the weights can be refitted later by hand. Bump `VERSION` in `engine.js` whenever the formula changes.

## Sources
Corfidi, The Colors of Sunset and Twilight (NOAA) · Pierson, Stanford sunset paper · sunsethue.com/accuracy · open-meteo.com · EUMETSAT EUMETView
