import { app } from "./app.js";

const port = Number(process.env.PORT ?? 3060);
app.listen(port, () => console.log(`Supershop on http://localhost:${port}`));
