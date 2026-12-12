      // ── 一键启动 / 停止（QQ+B站+桌宠+语音）────────────────────────────
      const launch = overview?.launch ?? {};
      const [launchSel, setLaunchSel] = useState({ qq: true, bili: true, pet: false, voice: false });
      const [voiceBranch, setVoiceBranch] = useState("voice-local");
      const [launchResult, setLaunchResult] = useState(null);
      const [launchErr, setLaunchErr] = useState(null);