const express = require('express');
const cors = require('cors');
const util = require('minecraft-server-util');
const NodeCache = require('node-cache');

const app = express();
const cache = new NodeCache({ stdTTL: 30 }); // 30秒キャッシュ

app.use(cors());

const TARGET_HOST = 'zonsurvival.ddns.net';
const JAVA_PORT = 25565;
const BEDROCK_PORT = 19132;

app.get(['/', '/api/status'], async (req, res) => {
    const cacheKey = `full:${TARGET_HOST}`;
    
    const cachedData = cache.get(cacheKey);
    if (cachedData) {
        return res.json({ cached: true, ...cachedData });
    }

    const [javaStatusRes, javaQueryRes, bedrockStatusRes] = await Promise.allSettled([
        util.status(TARGET_HOST, JAVA_PORT, { timeout: 5000, enableSRV: true }),
        util.queryFull(TARGET_HOST, JAVA_PORT, { timeout: 3000, enableSRV: true }),
        util.statusBedrock(TARGET_HOST, BEDROCK_PORT, { timeout: 3000 })
    ]);

    const javaOk = javaStatusRes.status === 'fulfilled';
    const queryOk = javaQueryRes.status === 'fulfilled';
    const bedrockOk = bedrockStatusRes.status === 'fulfilled';

    if (!javaOk && !bedrockOk) {
        return res.status(200).json({
            online: false,
            host: TARGET_HOST,
            error: 'サーバーがオフラインか、すべてのポートに接続できません',
            updatedAt: new Date().toISOString()
        });
    }

    const javaData = javaOk ? javaStatusRes.value : null;
    const queryData = queryOk ? javaQueryRes.value : null;
    const bedrockData = bedrockOk ? bedrockStatusRes.value : null;

    const responseData = {
        online: true,
        host: TARGET_HOST,
        java: javaOk ? {
            online: true,
            port: JAVA_PORT,
            motd: javaData.motd,
            version: javaData.version,
            players: {
                online: javaData.players.online,
                max: javaData.players.max,
                list: javaData.players.sample || []
            },
            mods: javaData.mods || [],
            favicon: javaData.favicon || null,
            latency: javaData.roundTripLatency,
            rawResponse: javaData.rawResponse
        } : { online: false, error: 'Java版ポート(SLP)から応答がありません' },
        query: queryOk ? {
            available: true,
            software: queryData.software || null,
            version: queryData.version || null,
            plugins: queryData.plugins || [],
            map: queryData.map || null,
            gametype: queryData.gametype || null,
            players: queryData.players.list || [],
            hostIP: queryData.hostIP || null,
            hostPort: queryData.hostPort || null
        } : { available: false, reason: 'サーバー側でQueryが無効化されているか、ポートが閉じています' },
        bedrock: bedrockOk ? {
            online: true,
            port: BEDROCK_PORT,
            motd: bedrockData.motd,
            version: bedrockData.version,
            players: {
                online: bedrockData.players.online,
                max: bedrockData.players.max
            },
            gamemode: bedrockData.gamemode || null,
            serverGUID: bedrockData.serverGUID || null
        } : { online: false, error: '統合版ポート(UDP)から応答がありません' },
        updatedAt: new Date().toISOString()
    };

    cache.set(cacheKey, responseData);
    res.json({ cached: false, ...responseData });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Full status API running on port ${PORT}`);
});
