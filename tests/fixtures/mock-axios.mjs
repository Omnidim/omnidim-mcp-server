import { appendFileSync, readFileSync } from "node:fs";
import axios from "axios";

axios.defaults.adapter = async (config) => {
    appendFileSync(process.env.API_LOG, `${config.method?.toUpperCase()} ${config.url}\n`);
    return {
        data: JSON.parse(readFileSync(process.env.API_REPLY, "utf8")),
        status: 200,
        statusText: "OK",
        headers: { "content-type": "application/json" },
        config,
    };
};
