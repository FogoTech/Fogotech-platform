// Systems installed at a site: types, sub-types and typical parts (suggestions – anything can be typed).

export const SYSTEM_TYPES: { value: string; icon: string; subTypes: string[]; parts: string[] }[] = [
  { value: "CCTV", icon: "📹", subTypes: ["IP", "Analogue HD (TVI/CVI/AHD)", "Analogue (CVBS)", "Hybrid", "Cloud"],
    parts: ["NVR", "DVR", "Camera – turret", "Camera – bullet", "Camera – dome", "Camera – PTZ", "PoE switch", "Hard drive", "Monitor", "Power supply"] },
  { value: "Intruder alarm", icon: "🚨", subTypes: ["Wired", "Wireless", "Hybrid", "Monitored (ARC)", "Bells only"],
    parts: ["Control panel", "Keypad", "PIR detector", "Dual-tech detector", "Door contact", "Shock sensor", "External sounder", "Internal sounder", "Communicator / dialler", "Wireless expander", "Battery"] },
  { value: "Access control", icon: "🔑", subTypes: ["Standalone", "Networked", "Cloud", "Keypad only"],
    parts: ["Controller", "Reader", "Keypad", "Maglock", "Electric strike", "Exit button", "Break glass", "Door contact", "Power supply", "Fobs / cards"] },
  { value: "Door entry / intercom", icon: "🔔", subTypes: ["IP / SIP", "2-wire", "Multi-wire (analogue)", "GSM", "Wireless"],
    parts: ["Door station", "Indoor monitor", "Handset", "Power supply", "Distributor / switch", "Lock / strike", "Exit button", "Concierge station"] },
  { value: "Network", icon: "🌐", subTypes: ["Business", "Home", "Managed", "Unmanaged"],
    parts: ["Router", "Firewall", "Switch", "PoE switch", "Patch panel", "Data cabinet", "UPS", "NAS / server"] },
  { value: "WiFi", icon: "📶", subTypes: ["Cloud managed", "Controller based", "Standalone", "Mesh"],
    parts: ["Access point", "Controller", "PoE switch", "PoE injector"] },
  { value: "Audio", icon: "🔊", subTypes: ["100V line", "Low impedance", "Networked (Dante / IP)", "PA / voice alarm"],
    parts: ["Amplifier", "Mixer", "Ceiling speaker", "Wall speaker", "Microphone", "Music source", "Zone controller"] },
  { value: "Visual", icon: "📺", subTypes: ["Digital signage", "Meeting room", "Video wall", "TV distribution"],
    parts: ["Display", "Projector", "Screen", "Media player", "HDMI matrix / extender", "Bracket"] },
  { value: "Fire alarm", icon: "🔥", subTypes: ["Conventional", "Addressable", "Wireless"],
    parts: ["Control panel", "Smoke detector", "Heat detector", "Call point", "Sounder", "Beacon", "Interface"] },
  { value: "Other", icon: "🧰", subTypes: [], parts: [] },
];

export const systemIcon = (t: string) => SYSTEM_TYPES.find((s) => s.value === t)?.icon ?? "🧰";

export type SystemPart = { id?: string; part: string; make: string; model: string; quantity: number; notes: string };
