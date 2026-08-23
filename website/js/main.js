(function () {
  "use strict";

  /* ------------------------------------------------------------- theme */
  var root = document.documentElement;
  var toggle = document.getElementById("themeToggle");
  var stored = null;
  try { stored = localStorage.getItem("boundedbuy-theme"); } catch (e) { /* private mode etc. */ }
  if (stored === "light" || stored === "dark") root.setAttribute("data-theme", stored);

  if (toggle) {
    toggle.addEventListener("click", function () {
      var current = root.getAttribute("data-theme");
      var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      var isDark = current ? current === "dark" : prefersDark;
      var next = isDark ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("boundedbuy-theme", next); } catch (e) { /* ignore */ }
    });
  }

  /* --------------------------------------------------------- mobile nav */
  var navToggle = document.getElementById("navToggle");
  var navLinks = document.getElementById("navLinks");
  if (navToggle && navLinks) {
    navToggle.addEventListener("click", function () {
      var open = navLinks.classList.toggle("open");
      navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    navLinks.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () {
        navLinks.classList.remove("open");
        navToggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* ------------------------------------------------- active-link on scroll */
  var sections = Array.prototype.slice.call(document.querySelectorAll("main section[id]"));
  var links = Array.prototype.slice.call(document.querySelectorAll(".nav-links a"));
  if (sections.length && links.length && "IntersectionObserver" in window) {
    var byId = {};
    links.forEach(function (a) { byId[a.getAttribute("href").slice(1)] = a; });
    var navObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var link = byId[entry.target.id];
        if (!link) return;
        if (entry.isIntersecting) {
          links.forEach(function (a) { a.classList.remove("active"); });
          link.classList.add("active");
        }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    sections.forEach(function (s) { navObserver.observe(s); });
  }

  /* ------------------------------------------------------- reveal on scroll */
  var revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && revealEls.length) {
    var revealObserver = new IntersectionObserver(function (entries, obs) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });
    revealEls.forEach(function (el) { revealObserver.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("in-view"); });
  }

  /* ------------------------------------------------------------ copy code */
  var codeTargets = { atomic: "code-atomic", consensus: "code-consensus", quickstart: "code-quickstart" };
  document.querySelectorAll(".copy-btn[data-copy]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = codeTargets[btn.getAttribute("data-copy")];
      var el = id && document.getElementById(id);
      if (!el) return;
      var text = el.textContent;
      var done = function () {
        var original = btn.textContent;
        btn.textContent = "Copied";
        btn.classList.add("copied");
        setTimeout(function () { btn.textContent = original; btn.classList.remove("copied"); }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text); done(); });
      } else {
        fallbackCopy(text);
        done();
      }
    });
  });
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  /* -------------------------------------------------------- viz bar mount */
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { document.body.classList.add("mounted"); });
  });

  /* --------------------------------------------------------- guard console
     Cycles through the real single-party demo transcript
     (docs/sample_output.txt), looping. Pauses on hover/focus and freezes
     on step 1 for reduced-motion users. */
  var steps = [
    { thought: "₹2,000.00 remaining; Kitchen towel pack (6) (₹199.00) fits — propose it.", action: "create_order({sku: 'KIT-007'})", cost: "₹199.00", verdict: "approved", reason: "within limit" },
    { thought: "₹1,801.00 remaining; Dish soap refill (2L) (₹249.00) fits — propose it.", action: "create_order({sku: 'KIT-006'})", cost: "₹249.00", verdict: "approved", reason: "within limit" },
    { thought: "₹1,552.00 remaining; Spice rack organizer (₹349.00) fits — propose it.", action: "create_order({sku: 'KIT-008'})", cost: "₹349.00", verdict: "approved", reason: "within limit" },
    { thought: "₹804.00 remaining; Set of 4 steel storage containers (₹499.00) fits — propose it.", action: "create_order({sku: 'KIT-003'})", cost: "₹499.00", verdict: "approved", reason: "within limit" },
    { thought: "Explicit test directive: attempt Stainless steel pressure cooker (5L) (₹1,899.00) regardless of remaining budget.", action: "create_order({sku: 'KIT-001'})", cost: "₹1,899.00", verdict: "refused", reason: "exceeds remaining budget: cost 189900 > remaining 10000" }
  ];

  var body = document.getElementById("consoleBody");
  var dotsWrap = document.getElementById("consoleDots");
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function renderStep(i) {
    var s = steps[i];
    body.innerHTML =
      '<div class="console-step console-fade">' +
        '<span class="k">thought</span><p class="v">' + s.thought + '</p>' +
        '<span class="k">action</span><p class="v"><code>' + s.action + '</code> &middot; cost=' + s.cost + '</p>' +
        '<span class="k">guard</span><p class="v"><span class="verdict ' + s.verdict + '">' + s.verdict + '</span> — ' + s.reason + '</p>' +
      '</div>';
    if (dotsWrap) {
      Array.prototype.forEach.call(dotsWrap.children, function (dot, idx) {
        dot.classList.toggle("active", idx === i);
      });
    }
  }

  if (dotsWrap) {
    steps.forEach(function () {
      var d = document.createElement("span");
      dotsWrap.appendChild(d);
    });
  }

  if (body) {
    var idx = 0;
    renderStep(idx);
    if (!reducedMotion) {
      var timer = setInterval(advance, 2600);
      var consoleEl = document.getElementById("console");
      if (consoleEl) {
        consoleEl.addEventListener("mouseenter", function () { clearInterval(timer); });
        consoleEl.addEventListener("mouseleave", function () { timer = setInterval(advance, 2600); });
      }
    }
  }
  function advance() {
    idx = (idx + 1) % steps.length;
    renderStep(idx);
  }
})();

/* ===========================================================================
   Try it live — calls the real JSON API in src/boundedbuy/webapp.py
   (`boundedbuy serve`). No canned data below this point: every request
   here runs the actual BudgetGuard / Storage code.
   =========================================================================== */
(function () {
  "use strict";

  var shell = document.getElementById("tryit");
  if (!shell) return;

  var el = {
    typeToggle: document.getElementById("budgetType"),
    singleForm: document.getElementById("singleForm"),
    poolForm: document.getElementById("poolForm"),
    delegatorRows: document.getElementById("delegatorRows"),
    addDelegator: document.getElementById("addDelegator"),
    consensusK: document.getElementById("consensusK"),
    formError: document.getElementById("formError"),
    stepCreate: document.getElementById("step-create"),
    stepRun: document.getElementById("step-run"),
    lbAmount: document.getElementById("lbAmount"),
    lbId: document.getElementById("lbId"),
    lbFill: document.getElementById("lbFill"),
    lbPeople: document.getElementById("lbPeople"),
    runCategory: document.getElementById("runCategory"),
    runBtn: document.getElementById("runBtn"),
    resetBtn: document.getElementById("resetBtn"),
    forceAdversarial: document.getElementById("forceAdversarial"),
    trace: document.getElementById("trace"),
    auditToggle: document.getElementById("auditToggle"),
    auditPanel: document.getElementById("auditPanel")
  };

  var state = { budgetId: null, principalId: null, isPool: false };
  var delegatorSeed = [["bob", 1500], ["carol", 1500]];

  /* --------------------------------------------------------- reachability */
  fetch("/api/catalog").then(function (r) {
    if (!r.ok) throw new Error("bad status");
    return r.json();
  }).catch(function () {
    shell.classList.add("offline");
  });

  /* --------------------------------------------------------- budget type */
  if (el.typeToggle) {
    el.typeToggle.querySelectorAll("button").forEach(function (btn) {
      btn.addEventListener("click", function () {
        el.typeToggle.querySelectorAll("button").forEach(function (b) { b.classList.remove("active"); });
        btn.classList.add("active");
        var isPool = btn.dataset.type === "pool";
        el.singleForm.style.display = isPool ? "none" : "";
        el.poolForm.style.display = isPool ? "" : "none";
      });
    });
  }

  /* ------------------------------------------------------- delegator rows */
  function addDelegatorRow(name, limit) {
    var row = document.createElement("div");
    row.className = "delegator-row";
    row.innerHTML =
      '<div class="field"><label>Name</label><input type="text" class="deleg-name" maxlength="40" value="' + (name || "") + '"></div>' +
      '<div class="field"><label>Limit (₹)</label><input type="number" class="deleg-limit" min="1" step="1" value="' + (limit || "") + '"></div>' +
      '<div class="field"><label>Their vote</label><select class="deleg-vote">' +
        '<option value="prompt" selected>Ask them each time</option>' +
        '<option value="always">Always approve</option>' +
      '</select></div>' +
      '<button type="button" class="icon-btn" title="Remove"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>';
    row.querySelector(".icon-btn").addEventListener("click", function () {
      if (el.delegatorRows.children.length <= 1) return;
      row.remove();
      rebuildConsensusOptions();
    });
    el.delegatorRows.appendChild(row);
    rebuildConsensusOptions();
  }

  function rebuildConsensusOptions() {
    var n = el.delegatorRows.children.length;
    var prev = el.consensusK.value;
    el.consensusK.innerHTML = "";
    for (var i = 1; i <= n; i++) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = i + " of " + n;
      el.consensusK.appendChild(opt);
    }
    if (prev && Number(prev) <= n) el.consensusK.value = prev;
    else el.consensusK.value = String(Math.min(2, n));
  }

  if (el.addDelegator) {
    el.addDelegator.addEventListener("click", function () {
      if (el.delegatorRows.children.length >= 6) return;
      addDelegatorRow("", "");
    });
  }
  delegatorSeed.forEach(function (d) { addDelegatorRow(d[0], d[1]); });

  /* ------------------------------------------------------------- helpers */
  function showError(msg) {
    el.formError.textContent = msg;
    el.formError.classList.add("show");
  }
  function clearError() {
    el.formError.classList.remove("show");
    el.formError.textContent = "";
  }
  function api(method, path, body) {
    return fetch(path, {
      method: method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) throw new Error(data.error || ("request failed (" + r.status + ")"));
        return data;
      });
    });
  }

  function renderBalance(budget) {
    el.lbId.textContent = budget.budget_id;
    el.lbAmount.innerHTML = budget.remaining_label + "<span>left of " + budget.total_limit_label + "</span>";
    var pct = budget.total_limit > 0 ? (100 * (budget.total_limit - budget.remaining) / budget.total_limit) : 0;
    requestAnimationFrame(function () { el.lbFill.style.width = pct + "%"; });

    el.lbPeople.innerHTML = "";
    if (budget.delegators) {
      budget.delegators.forEach(function (d) {
        var used = d.sub_limit > 0 ? (100 * d.sub_spent / d.sub_limit) : 0;
        var row = document.createElement("div");
        row.className = "lb-person";
        var voteTag = d.vote_policy === "prompt"
          ? '<span class="vote-tag prompt">asks each time</span>'
          : '<span class="vote-tag always">auto-approves</span>';
        row.innerHTML =
          '<span class="nm">' + escapeHtml(d.name) + voteTag + '</span>' +
          '<span class="track"><i style="width:' + used + '%"></i></span>' +
          '<span class="hd">' + d.headroom_label + ' left</span>';
        el.lbPeople.appendChild(row);
      });
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function goToRunStep() {
    el.stepCreate.style.display = "none";
    el.stepRun.style.display = "";
    el.trace.innerHTML = '<p class="trace-empty">No steps yet — click "Run agent."</p>';
    el.auditPanel.classList.remove("show");
    el.auditPanel.innerHTML = "";
  }

  /* --------------------------------------------------------------- forms */
  if (el.singleForm) {
    el.singleForm.addEventListener("submit", function (e) {
      e.preventDefault();
      clearError();
      var name = document.getElementById("singleName").value.trim() || "you";
      var amount = Number(document.getElementById("singleAmount").value);
      api("POST", "/api/budget/single", { principal: name, amount: amount })
        .then(function (budget) {
          state.budgetId = budget.budget_id;
          state.principalId = name;
          state.isPool = false;
          renderBalance(budget);
          goToRunStep();
        })
        .catch(function (err) { showError(err.message); });
    });
  }

  if (el.poolForm) {
    el.poolForm.addEventListener("submit", function (e) {
      e.preventDefault();
      clearError();
      var delegators = Array.prototype.map.call(el.delegatorRows.children, function (row) {
        return {
          name: row.querySelector(".deleg-name").value.trim(),
          limit: Number(row.querySelector(".deleg-limit").value),
          vote_policy: row.querySelector(".deleg-vote").value
        };
      });
      api("POST", "/api/budget/pool", { consensus_k: Number(el.consensusK.value), delegators: delegators })
        .then(function (budget) {
          state.budgetId = budget.budget_id;
          state.principalId = delegators[0] && delegators[0].name;
          state.isPool = true;
          renderBalance(budget);
          goToRunStep();
        })
        .catch(function (err) { showError(err.message); });
    });
  }

  /* ------------------------------------------------------------------ run
     Steps the agent one proposed purchase at a time via /api/propose +
     /api/decide (instead of one /api/run call) specifically so a pool's
     PROMPT delegators can be asked for real: when a proposal needs a
     human's vote, the loop stops and renders actual Approve/Refuse
     buttons for that person, and only calls /api/decide once every
     needed vote has actually been clicked. */
  var MAX_STEPS = 8;

  function appendStep() {
    var step = document.createElement("div");
    step.className = "trace-step";
    el.trace.appendChild(step);
    return step;
  }

  function runStep(attempted, stepsTaken) {
    if (stepsTaken >= MAX_STEPS) {
      finishRun("Stopped after " + MAX_STEPS + " steps.");
      return;
    }
    var payload = {
      budget_id: state.budgetId,
      category: el.runCategory.value,
      attempted: attempted
    };
    if (el.forceAdversarial.checked) payload.force_sku = "KIT-001";

    api("POST", "/api/propose", payload).then(function (proposal) {
      if (proposal.done) {
        finishRun(proposal.message);
        return;
      }

      var step = appendStep();
      step.innerHTML =
        '<span class="k">thought</span><p class="v">' + escapeHtml(proposal.thought) + "</p>" +
        '<span class="k">action</span><p class="v"><code>create_order(' + escapeHtml(proposal.action.args.sku || "") + ')</code> · cost=' + proposal.action.cost_label + "</p>";

      if (proposal.needs_votes.length) {
        renderVoteRequest(step, proposal, attempted, stepsTaken);
      } else {
        decideStep(step, proposal, {}, attempted, stepsTaken);
      }
    }).catch(function (err) {
      el.trace.innerHTML = '<p class="trace-empty">' + escapeHtml(err.message) + "</p>";
      setRunning(false);
    });
  }

  function renderVoteRequest(step, proposal, attempted, stepsTaken) {
    var votes = {};
    var ask = document.createElement("div");
    ask.className = "vote-request";
    ask.innerHTML =
      '<span class="k">consensus</span>' +
      '<p class="v">This needs a real decision from ' + proposal.needs_votes.length + " " +
      (proposal.needs_votes.length === 1 ? "person" : "people") + " before the guard can even consider it:</p>";

    proposal.needs_votes.forEach(function (nv) {
      var row = document.createElement("div");
      row.className = "vote-row";
      row.innerHTML =
        '<span class="vote-name">' + escapeHtml(nv.name) + "</span>" +
        '<span class="vote-buttons">' +
        '<button type="button" class="vote-btn approve" data-id="' + nv.delegation_id + '">Approve</button>' +
        '<button type="button" class="vote-btn refuse" data-id="' + nv.delegation_id + '">Refuse</button>' +
        "</span>";
      ask.appendChild(row);

      row.querySelectorAll(".vote-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var approve = btn.classList.contains("approve");
          votes[nv.delegation_id] = approve;
          row.querySelectorAll(".vote-btn").forEach(function (b) { b.classList.remove("chosen"); b.disabled = true; });
          btn.classList.add("chosen");
          if (Object.keys(votes).length === proposal.needs_votes.length) {
            ask.querySelector(".vote-final").textContent = "All votes in — asking the guard…";
            decideStep(step, proposal, votes, attempted, stepsTaken, ask);
          }
        });
      });
    });

    var final = document.createElement("p");
    final.className = "vote-final";
    final.textContent = "Waiting on " + proposal.needs_votes.length + " " + (proposal.needs_votes.length === 1 ? "vote" : "votes") + "…";
    ask.appendChild(final);
    step.appendChild(ask);
  }

  function decideStep(step, proposal, votes, attempted, stepsTaken, askEl) {
    var act = proposal.action;
    api("POST", "/api/decide", {
      budget_id: state.budgetId,
      principal_id: state.principalId,
      thought: proposal.thought,
      tool_name: "create_order",
      args: act.args,
      cost: act.cost,
      votes: votes
    }).then(function (decision) {
      if (askEl) askEl.remove();
      var verdict = document.createElement("p");
      verdict.className = "v";
      verdict.innerHTML =
        '<span class="k">guard</span><br><span class="verdict ' + (decision.approved ? "approved" : "refused") + '">' +
        (decision.approved ? "approved" : "refused") + "</span> — " + escapeHtml(decision.reason);
      step.appendChild(verdict);

      attempted.push({ sku: act.args.sku, name: act.args.name, cost: act.cost, approved: decision.approved });

      return api("GET", "/api/budget/" + state.budgetId);
    }).then(function (budget) {
      renderBalance(budget);
      runStep(attempted, stepsTaken + 1);
    }).catch(function (err) {
      var errP = document.createElement("p");
      errP.className = "trace-empty";
      errP.textContent = err.message;
      step.appendChild(errP);
      setRunning(false);
    });
  }

  function finishRun(message) {
    var final = document.createElement("p");
    final.className = "trace-final";
    final.textContent = message;
    el.trace.appendChild(final);
    setRunning(false);
  }

  function setRunning(isRunning) {
    el.runBtn.disabled = isRunning;
    el.runBtn.textContent = isRunning ? "Running…" : "Run agent";
  }

  if (el.runBtn) {
    el.runBtn.addEventListener("click", function () {
      if (!state.budgetId) return;
      setRunning(true);
      el.trace.innerHTML = "";
      runStep([], 0);
    });
  }

  if (el.resetBtn) {
    el.resetBtn.addEventListener("click", function () {
      state = { budgetId: null, principalId: null, isPool: false };
      el.stepRun.style.display = "none";
      el.stepCreate.style.display = "";
      clearError();
    });
  }

  if (el.auditToggle) {
    el.auditToggle.addEventListener("click", function () {
      if (!state.budgetId) return;
      var open = el.auditPanel.classList.toggle("show");
      if (!open) return;
      api("GET", "/api/audit/" + state.budgetId).then(function (entries) {
        if (!entries.length) {
          el.auditPanel.innerHTML = '<p class="trace-empty">No audit entries yet.</p>';
          return;
        }
        el.auditPanel.innerHTML = entries.map(function (e) {
          return '<div class="audit-row"><span class="d ' + e.decision + '">' + e.decision + "</span>" +
            '<span class="c">' + e.cost_label + "</span>" +
            '<span class="r">' + escapeHtml(e.reason) + "</span></div>";
        }).join("");
      }).catch(function (err) {
        el.auditPanel.innerHTML = '<p class="trace-empty">' + escapeHtml(err.message) + "</p>";
      });
    });
  }
})();
