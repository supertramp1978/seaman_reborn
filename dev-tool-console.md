  # // クラスリストとインラインスタイルを確認

  const el = document.getElementById('resume-screen');

undefined


---

  console.log('classList:', [...el.classList]);

VM1121:1 classList: ['visible']0: "visible"length: 1[[Prototype]]: Array(0)

---

  console.log('inline style:', el.getAttribute('style'));

undefined

---

# また、キャッシュの可能性を排除するため Ctrl+Shift+R（ハードリロード） してから再テスト
症状は同じ

---

#  EC2 のファイルにこの行が反映されているか確認するコマンド：

 "grep -n 'pointer-events' /opt/seaman_reborn/index.html"



54:      #title-screen.fade-out { opacity: 0; pointer-events: none; }

124:        pointer-events: none;

134:        pointer-events: none;

162:        pointer-events: none; letter-spacing: 0.1em;

180:         pointer-events: none; /* display:flex が hidden 属性の display:none を上書きするため */

182:      #intro-screen.visible  { opacity: 1; pointer-events: auto; }

183:      #intro-screen.fade-out { opacity: 0; pointer-events: none; }

209:    pointer-events: none; /* display:flex が hidden 属性の display:none を上書きするため */

212:      #resume-screen.fade-out { opacity: 0; pointer-events: none; }