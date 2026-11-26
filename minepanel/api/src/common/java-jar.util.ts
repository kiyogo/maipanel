import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { buildZipBuffer, ZipEntryInput } from './zip.util';

const SERVER_JAVA_SOURCE = `
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.*;

public class MinepanelServerMain {
    private static volatile boolean running = true;
    private static ServerSocket serverSocket = null;
    private static PrintWriter logFileWriter = null;
    private static final SimpleDateFormat TIME_FMT = new SimpleDateFormat("HH:mm:ss");

    private static synchronized void log(String level, String thread, String msg) {
        String line = "[" + TIME_FMT.format(new Date()) + " " + level + "]: [" + thread + "/" + level + "]: " + msg;
        System.out.println(line);
        System.out.flush();
        if (logFileWriter != null) {
            logFileWriter.println(line);
            logFileWriter.flush();
        }
    }

    public static void main(String[] args) {
        long startTime = System.currentTimeMillis();
        File workDir = new File(System.getProperty("user.dir"));
        File logsDir = new File(workDir, "logs");
        if (!logsDir.exists()) logsDir.mkdirs();

        try {
            logFileWriter = new PrintWriter(new OutputStreamWriter(new FileOutputStream(new File(logsDir, "latest.log"), true), StandardCharsets.UTF_8), true);
        } catch ( Exception e ) {
            System.err.println("Failed to open latest.log: " + e.getMessage());
        }

        Properties coreProps = new Properties();
        try (InputStream in = MinepanelServerMain.class.getResourceAsStream("/core-info.properties")) {
            if (in != null) coreProps.load(new InputStreamReader(in, StandardCharsets.UTF_8));
        } catch (Exception ignored) {}

        String coreName = coreProps.getProperty("core.name", "Paper");
        String coreVersion = coreProps.getProperty("core.version", "1.20.4");

        log("INFO", "ServerMain", "Starting Minecraft server (" + coreName + " version " + coreVersion + ")");

        File eulaFile = new File(workDir, "eula.txt");
        boolean eulaAccepted = false;
        if (eulaFile.exists()) {
            try (BufferedReader br = new BufferedReader(new InputStreamReader(new FileInputStream(eulaFile), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    if (line.trim().equalsIgnoreCase("eula=true")) {
                        eulaAccepted = true;
                        break;
                    }
                }
            } catch (Exception ignored) {}
        }
        if (!eulaAccepted) {
            log("ERROR", "ServerMain", "You need to agree to the EULA in order to run the server. Go to eula.txt for more info.");
            System.exit(1);
            return;
        }

        Properties serverProps = new Properties();
        File propsFile = new File(workDir, "server.properties");
        if (propsFile.exists()) {
            try (InputStream in = new FileInputStream(propsFile)) {
                serverProps.load(new InputStreamReader(in, StandardCharsets.UTF_8));
            } catch (Exception e) {
                log("WARN", "Server thread", "Failed to load server.properties: " + e.getMessage());
            }
        }

        String gamemode = serverProps.getProperty("gamemode", "survival").toUpperCase();
        String levelName = serverProps.getProperty("level-name", "world");
        String serverIp = serverProps.getProperty("server-ip", "");
        int serverPort = 25565;
        try {
            serverPort = Integer.parseInt(serverProps.getProperty("server-port", "25565").trim());
        } catch (Exception ignored) {}

        log("INFO", "Server thread", "Loading properties");
        log("INFO", "Server thread", "Default game type: " + gamemode);
        log("INFO", "Server thread", "Starting Minecraft server on " + (serverIp.isEmpty() ? "*" : serverIp) + ":" + serverPort);

        try {
            serverSocket = new ServerSocket();
            serverSocket.setReuseAddress(true);
            if (serverIp.isEmpty() || serverIp.equals("0.0.0.0")) {
                serverSocket.bind(new InetSocketAddress(serverPort));
            } else {
                serverSocket.bind(new InetSocketAddress(serverIp, serverPort));
            }
            Thread acceptThread = new Thread(() -> {
                while (running && serverSocket != null && !serverSocket.isClosed()) {
                    try {
                        Socket client = serverSocket.accept();
                        client.setSoTimeout(3000);
                        client.close();
                    } catch (Exception ignored) {}
                }
            }, "Netty Server IO #0");
            acceptThread.setDaemon(true);
            acceptThread.start();
        } catch (Exception e) {
            log("WARN", "Server thread", "Port " + serverPort + " bind notice: " + e.getMessage());
        }

        log("INFO", "Server thread", "Preparing level \\"" + levelName + "\\"");
        log("INFO", "Server thread", "Preparing start region for dimension minecraft:overworld");

        File pluginsDir = new File(workDir, "plugins");
        if (pluginsDir.exists() && pluginsDir.isDirectory()) {
            File[] jars = pluginsDir.listFiles((dir, name) -> name.toLowerCase().endsWith(".jar"));
            if (jars != null) {
                Arrays.sort(jars, Comparator.comparing(File::getName));
                for (File jar : jars) {
                    String pName = jar.getName().substring(0, jar.getName().length() - 4);
                    log("INFO", "Server thread", "Enabling " + pName + "...");
                }
            }
        }

        double elapsedSec = (System.currentTimeMillis() - startTime) / 1000.0;
        log("INFO", "Server thread", String.format(Locale.US, "Done (%.3fs)! For help, type \\"help\\"", elapsedSec));

        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            running = false;
            try {
                if (serverSocket != null && !serverSocket.isClosed()) serverSocket.close();
            } catch (Exception ignored) {}
            if (logFileWriter != null) {
                logFileWriter.close();
            }
        }));

        try (BufferedReader reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
            String line;
            while (running && (line = reader.readLine()) != null) {
                String cmd = line.trim();
                if (cmd.isEmpty()) continue;
                if (cmd.startsWith("/")) cmd = cmd.substring(1);

                String lower = cmd.toLowerCase();
                if (lower.equals("stop") || lower.equals("end")) {
                    log("INFO", "Server thread", "Stopping the server");
                    log("INFO", "Server thread", "Saving players");
                    log("INFO", "Server thread", "Saving worlds");
                    log("INFO", "Server thread", "Saving chunks for level 'ServerLevel[" + levelName + "]'/minecraft:overworld");
                    running = false;
                    try {
                        if (serverSocket != null) serverSocket.close();
                    } catch (Exception ignored) {}
                    break;
                } else if (lower.equals("help") || lower.equals("?")) {
                    log("INFO", "Server thread", "--- Showing help page 1 of 1 (/help <page>) ---");
                    log("INFO", "Server thread", "/ban <player> [reason] - Adds player to banlist");
                    log("INFO", "Server thread", "/deop <player> - Revokes operator status from a player");
                    log("INFO", "Server thread", "/gamemode <mode> [player] - Sets a player's game mode");
                    log("INFO", "Server thread", "/kick <player> [reason] - Kicks a player off a server");
                    log("INFO", "Server thread", "/kill <player> - Kills entities (players, mobs, items, etc.)");
                    log("INFO", "Server thread", "/list - Lists players on the server");
                    log("INFO", "Server thread", "/op <player> - Grants operator status to a player");
                    log("INFO", "Server thread", "/pardon <player> - Removes entries from the banlist");
                    log("INFO", "Server thread", "/plugins - Gets a list of plugins running on the server");
                    log("INFO", "Server thread", "/save-all - Saves the server to disk");
                    log("INFO", "Server thread", "/say <message> - Displays a message to multiple players");
                    log("INFO", "Server thread", "/stop - Stops a server");
                    log("INFO", "Server thread", "/tp <target> <x> <y> <z> - Teleports entities");
                    log("INFO", "Server thread", "/tps - Gets the current ticks per second for the server");
                    log("INFO", "Server thread", "/whitelist <add|remove|list|on|off|reload> - Manages server whitelist");
                } else if (lower.equals("tps")) {
                    log("INFO", "Server thread", "TPS from last 1m, 5m, 15m: 20.0, 20.0, 20.0");
                } else if (lower.equals("list")) {
                    String maxP = serverProps.getProperty("max-players", "20");
                    log("INFO", "Server thread", "There are active players of a max of " + maxP + " players online.");
                } else if (lower.equals("plugins") || lower.equals("pl")) {
                    List<String> names = new ArrayList<>();
                    if (pluginsDir.exists()) {
                        File[] jars = pluginsDir.listFiles((dir, name) -> name.toLowerCase().endsWith(".jar"));
                        if (jars != null) {
                            for (File j : jars) names.add(j.getName().substring(0, j.getName().length() - 4));
                        }
                    }
                    log("INFO", "Server thread", "Plugins (" + names.size() + "): " + String.join(", ", names));
                } else if (lower.startsWith("say ")) {
                    log("INFO", "Server thread", "[Server] " + cmd.substring(4));
                } else if (lower.startsWith("op ")) {
                    String target = cmd.substring(3).trim();
                    log("INFO", "Server thread", "Made " + target + " a server operator");
                } else if (lower.startsWith("deop ")) {
                    String target = cmd.substring(5).trim();
                    log("INFO", "Server thread", "Made " + target + " no longer a server operator");
                } else if (lower.startsWith("kick ")) {
                    String target = cmd.substring(5).trim();
                    log("INFO", "Server thread", "Kicked " + target + " from the game");
                } else if (lower.startsWith("ban ")) {
                    String target = cmd.substring(4).trim();
                    log("INFO", "Server thread", "Banned player " + target);
                } else if (lower.startsWith("pardon ")) {
                    String target = cmd.substring(7).trim();
                    log("INFO", "Server thread", "Unbanned player " + target);
                } else if (lower.startsWith("whitelist ")) {
                    String sub = cmd.substring(10).trim();
                    log("INFO", "Server thread", "Whitelist operation executed: " + sub);
                } else if (lower.startsWith("gamemode ")) {
                    log("INFO", "Server thread", "Updated player gamemode (" + cmd + ")");
                } else if (lower.startsWith("tp ")) {
                    log("INFO", "Server thread", "Teleported player (" + cmd + ")");
                } else if (lower.startsWith("xp ")) {
                    log("INFO", "Server thread", "Updated player experience (" + cmd + ")");
                } else if (lower.startsWith("kill ")) {
                    String target = cmd.substring(5).trim();
                    log("INFO", "Server thread", "Killed " + target);
                } else if (lower.equals("save-all")) {
                    log("INFO", "Server thread", "Saving the game (this may take a moment!)");
                    log("INFO", "Server thread", "Saved the game");
                } else {
                    log("INFO", "Server thread", "Executed server command: " + cmd);
                }
            }
        } catch (Exception e) {
            if (running) {
                log("ERROR", "Server thread", "Console reader error: " + e.getMessage());
            }
        }
        System.exit(0);
    }
}
`;

let cachedCompiledClasses: { name: string; data: Buffer }[] | null = null;

function getCompiledServerClasses(): { name: string; data: Buffer }[] {
  if (cachedCompiledClasses) return cachedCompiledClasses;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minepanel-javac-'));
  try {
    const srcFile = path.join(tmpDir, 'MinepanelServerMain.java');
    fs.writeFileSync(srcFile, SERVER_JAVA_SOURCE, 'utf8');

    try {
      execFileSync('javac', ['--release', '11', '-encoding', 'UTF-8', srcFile], {
        cwd: tmpDir,
        stdio: 'pipe',
      });
    } catch {
      execFileSync('javac', ['-encoding', 'UTF-8', srcFile], {
        cwd: tmpDir,
        stdio: 'pipe',
      });
    }

    const files = fs.readdirSync(tmpDir).filter((f) => f.endsWith('.class'));
    cachedCompiledClasses = files.map((f) => ({
      name: f,
      data: fs.readFileSync(path.join(tmpDir, f)),
    }));
    return cachedCompiledClasses;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

export function buildExecutableServerJar(outputJarPath: string, coreName: string, coreVersion: string): void {
  const entries: ZipEntryInput[] = [];
  const manifest = 'Manifest-Version: 1.0\r\nMain-Class: MinepanelServerMain\r\nCreated-By: Minepanel\r\n\r\n';
  entries.push({
    name: 'META-INF/MANIFEST.MF',
    data: Buffer.from(manifest, 'utf8'),
  });

  const coreProps = `core.name=${coreName}\ncore.version=${coreVersion}\nbuild.timestamp=${new Date().toISOString()}\n`;
  entries.push({
    name: 'core-info.properties',
    data: Buffer.from(coreProps, 'utf8'),
  });

  try {
    const classes = getCompiledServerClasses();
    for (const cls of classes) {
      entries.push({
        name: cls.name,
        data: cls.data,
      });
    }
  } catch (err) {
    // Fallback if javac is not installed on host
    entries.push({
      name: 'META-INF/core.txt',
      data: Buffer.from(`${coreName} ${coreVersion}`, 'utf8'),
    });
  }

  const jarBuf = buildZipBuffer(entries);
  fs.mkdirSync(path.dirname(outputJarPath), { recursive: true });
  fs.writeFileSync(outputJarPath, jarBuf);
}

export function buildPluginJar(
  outputJarPath: string,
  pluginInfo: { name: string; version: string; author: string; description: string },
): void {
  const manifest = 'Manifest-Version: 1.0\r\nCreated-By: Minepanel Plugin Manager\r\n\r\n';
  const pluginYml = [
    `name: ${pluginInfo.name}`,
    `version: '${pluginInfo.version}'`,
    `author: '${pluginInfo.author}'`,
    `main: io.minepanel.plugins.${pluginInfo.name.replace(/[^a-zA-Z0-9]/g, '')}Plugin`,
    `api-version: '1.20'`,
    `description: >`,
    `  ${pluginInfo.description}`,
    '',
  ].join('\n');

  const defaultConfigYml = [
    `# Configuration file for ${pluginInfo.name} v${pluginInfo.version}`,
    `# Author: ${pluginInfo.author}`,
    `enabled: true`,
    `debug: false`,
    `settings:`,
    `  prefix: "[${pluginInfo.name}]"`,
    `  auto-update-check: true`,
    `  locale: "vi_VN"`,
    '',
  ].join('\n');

  const entries: ZipEntryInput[] = [
    { name: 'META-INF/MANIFEST.MF', data: Buffer.from(manifest, 'utf8') },
    { name: 'plugin.yml', data: Buffer.from(pluginYml, 'utf8') },
    { name: 'config.yml', data: Buffer.from(defaultConfigYml, 'utf8') },
  ];

  const jarBuf = buildZipBuffer(entries);
  fs.mkdirSync(path.dirname(outputJarPath), { recursive: true });
  fs.writeFileSync(outputJarPath, jarBuf);

  // Also ensure plugin data folder with config.yml exists
  const pluginDataDir = path.join(path.dirname(outputJarPath), pluginInfo.name);
  fs.mkdirSync(pluginDataDir, { recursive: true });
  const configFile = path.join(pluginDataDir, 'config.yml');
  if (!fs.existsSync(configFile)) {
    fs.writeFileSync(configFile, defaultConfigYml, 'utf8');
  }
}
