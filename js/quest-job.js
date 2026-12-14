// ✅ 載入任務資料
fetch("/mo_data/data/quest-job.json")
  .then(res => res.json())
  .then(data => initStarTasks(data))
  .catch(err => {
    console.error("❌ JSON 載入失敗：", err);
    document.getElementById("starContainer").innerHTML = "<p>無法載入任務資料</p>";
  });

// ✅ 轉職任務是一條連續流程：上方放步驟快速跳轉，下面依序列出每個任務
function initStarTasks(data) {
  const container = document.getElementById("starContainer");
  if (!container) return;

  const nav = document.createElement("nav");
  nav.className = "star-tabs step-nav";
  nav.setAttribute("aria-label", "轉職任務步驟");

  const list = document.createElement("div");
  list.className = "tab-contents";

  data.forEach((task, i) => {
    const id = `job-step-${i + 1}`;

    const link = document.createElement("a");
    link.className = "tab-btn";
    link.href = `#${id}`;
    link.innerHTML = `<span class="step-no">${i + 1}</span>${task.star_q}`;
    nav.appendChild(link);

    let imageRow = "";
    if (task.image) {
      const imgSrc = `/mo_data/pic/quest/${task.image.toLowerCase()}`;
      imageRow = `
        <tr>
          <td>任務參考圖</td>
          <td>
            <div class="mission-image-box">
              <img src="${imgSrc}" class="mission-img" alt="任務圖片" onerror="this.closest('tr').style.display='none'">
            </div>
          </td>
        </tr>`;
    }

    const card = document.createElement("div");
    card.className = "mission-card";
    card.id = id;
    card.innerHTML = `
      <h3><span class="step-no">${i + 1}</span>${task.star_q}</h3>
      <table class="mission-table">
        <tr><td>任務條件</td><td>${task.restriction || "-"}</td></tr>
        <tr><td>任務流程</td><td>${(task.process || "-").replace(/\n/g, "<br>")}</td></tr>
        <tr><td>任務獎勵</td><td>${(task.award || "-").replace(/\n/g, "<br>")}</td></tr>
        ${task.remark ? `<tr><td>備註</td><td>${task.remark.replace(/\n/g, "<br>")}</td></tr>` : ""}
        ${imageRow}
      </table>`;
    list.appendChild(card);
  });

  container.innerHTML = "";
  container.append(nav, list);
}
