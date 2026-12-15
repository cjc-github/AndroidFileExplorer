export interface ParsedDeviceAddress {
  ip: string;
  port: number;
}

export function parseDeviceAddress(
  raw: string,
  fallbackPort: number,
): ParsedDeviceAddress {
  const text = raw.trim().replace(/：/g, ":");
  let host = text;
  let port = fallbackPort;

  if (text.startsWith("[") && text.includes("]:")) {
    const [bracketHost, portPart] = text.slice(1).split("]:", 2);
    const parsed = Number(portPart);
    if (portPart && Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
      host = bracketHost;
      port = parsed;
    }
  } else if (text.split(":").length === 2) {
    const [singleHost, portPart] = text.split(":");
    const parsed = Number(portPart);
    if (portPart && Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
      host = singleHost;
      port = parsed;
    }
  }

  return { ip: host, port };
}
