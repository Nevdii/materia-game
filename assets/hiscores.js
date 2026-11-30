// Renders site/hiscores.json (written by the bot) into the Hiscores and PVP tables, and the frozen
// site/season1.json (made once by `npm run freeze-season1`) into the Season 1 tab's copies of them.
// Plain script, no dependencies. Player names are inserted with textContent
// so a hostile Twitch name can never inject markup.

// `p` is the id prefix ('' for the live tabs, 's1-' for Season 1), `url` the JSON to load, and
// `missing` the message shown when that file isn't there (Season 1 before it has been frozen).
function mountBoards(p, url, missing) {
  var body = document.getElementById(p + 'hs-body');
  var stats = document.getElementById(p + 'hs-stats');
  var banner = document.getElementById(p + 'hs-banner');
  var updated = document.getElementById(p + 'hs-updated');
  var search = document.getElementById(p + 'hs-search');
  if (!body) return;
  var frozen = p !== ''; // Season 1 is a finished season: "Final standings", not "Updated 3 min ago"
  var data = null;
  var openSpare = {}; // players whose "Materia." list is expanded (kept across searches/refreshes)

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function timeAgo(iso) {
    var seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (seconds < 90) return 'just now';
    var minutes = Math.round(seconds / 60);
    if (minutes < 60) return minutes + ' min ago';
    var hours = Math.round(minutes / 60);
    if (hours < 36) return hours + ' hr ago';
    return Math.round(hours / 24) + ' days ago';
  }

  // One piece of gear, FF7-menu style: "Wpn. Buster Sword" then its slots as
  // orbs in the order the player filled them. Slots are linked in pairs (an
  // even count is all joined pairs; an odd count leaves the last one on its
  // own), like the in-game materia sockets.
  function renderGear(gear) {
    var row = el('div', 'gear');
    row.appendChild(el('span', 'gear-label', gear.label));
    row.appendChild(el('span', 'gear-name', gear.name));
    var sockets = el('span', 'sockets');
    for (var i = 0; i < gear.slots.length; i += 2) {
      var group = gear.slots.slice(i, i + 2);
      var link = el('span', group.length === 2 ? 'link joined' : 'link');
      group.forEach(function (slot) {
        var orb = el('span', slot ? 'orb ' + slot.color : 'orb empty');
        orb.title = slot ? slot.name : 'Empty slot';
        link.appendChild(orb);
      });
      sockets.appendChild(link);
    }
    row.appendChild(sockets);
    return row;
  }

  // The expandable "Materia." line under Wpn./Arm.: a link-coloured button that opens the player's
  // unequipped materia. Closed by default - the full list would make every row far too tall.
  function renderSpare(name, spare) {
    var wrap = el('div', 'spare');
    var toggle = el('button', 'gear gear-toggle');
    toggle.type = 'button';
    var count = spare.reduce(function (sum, m) { return sum + m.qty; }, 0);
    toggle.appendChild(el('span', 'gear-toggle-label', 'Materia.'));
    toggle.appendChild(el('span', 'gear-toggle-count', count ? '(' + count + ')' : '(none)'));
    var caret = el('span', 'gear-toggle-caret', '\u25B8');
    toggle.appendChild(caret);

    var panel = el('div', 'spare-list');
    var panelId = p + 'spare-' + name.replace(/[^a-z0-9]/gi, '_');
    panel.id = panelId;
    toggle.setAttribute('aria-controls', panelId);
    if (spare.length === 0) {
      panel.appendChild(el('span', 'spare-empty', 'No unequipped materia.'));
    } else {
      spare.forEach(function (m) {
        var chip = el('span', 'spare-item');
        chip.appendChild(el('span', 'orb ' + m.color));
        chip.appendChild(el('span', 'spare-name', m.name));
        if (m.qty > 1) chip.appendChild(el('span', 'spare-qty', '\u00D7' + m.qty));
        panel.appendChild(chip);
      });
    }

    function apply() {
      var open = !!openSpare[name];
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      caret.textContent = open ? '\u25BE' : '\u25B8';
      panel.hidden = !open;
    }
    toggle.addEventListener('click', function () { openSpare[name] = !openSpare[name]; apply(); });
    apply();

    wrap.appendChild(toggle);
    wrap.appendChild(panel);
    return wrap;
  }

  function renderStats() {
    stats.textContent = '';
    var entries = data.entries;
    var totalKills = entries.reduce(function (sum, e) { return sum + e.bossesDefeated; }, 0);
    var topBoss = entries.length ? entries[0].bossesDefeated : 0;
    [
      [entries.length, 'players ranked'],
      [totalKills, 'boss clears'],
      [data.bosses.length ? topBoss + ' / ' + data.bosses.length : '-', 'furthest progress'],
    ].forEach(function (pair) {
      var box = el('div', 'stat');
      box.appendChild(el('div', 'value', String(pair[0])));
      box.appendChild(el('div', 'label', pair[1]));
      stats.appendChild(box);
    });
  }

  function render() {
    var query = (search.value || '').trim().toLowerCase();
    var bossName = {};
    data.bosses.forEach(function (b) { bossName[b.key] = b.name; });

    body.textContent = '';
    var shown = data.entries.filter(function (e) { return !query || e.name.toLowerCase().indexOf(query) !== -1; });

    if (shown.length === 0) {
      var row = el('tr');
      var cell = el('td', 'muted', data.entries.length ? 'No players match that search.' : 'No one is on the board yet - equip a materia with !equip to appear here!');
      cell.colSpan = 5;
      row.appendChild(cell);
      body.appendChild(row);
      return;
    }

    shown.forEach(function (e) {
      var tr = el('tr', e.rank <= 3 ? 'top' + e.rank : '');
      tr.appendChild(el('td', 'num rank', String(e.rank)));

      var nameCell = el('td');
      var player = el('div', 'player');
      player.appendChild(el('span', null, e.name));
      (e.pets || []).forEach(function (pet) { player.appendChild(el('span', 'pet', pet)); });
      nameCell.appendChild(player);
      if (e.loadout && e.loadout.length) {
        var loadout = el('div', 'loadout');
        e.loadout.forEach(function (gear) { loadout.appendChild(renderGear(gear)); });
        // Older hiscores.json files (before the bot's next export) have no `spare` - then no link.
        if (e.spare) loadout.appendChild(renderSpare(e.name, e.spare));
        nameCell.appendChild(loadout);
      }
      tr.appendChild(nameCell);

      var progressCell = el('td');
      var progress = el('div', 'progress');
      var pips = el('div', 'pips');
      var defeated = {};
      (e.defeated || []).forEach(function (k) { defeated[k] = true; });
      data.bosses.forEach(function (b) {
        var pip = el('span', (defeated[b.key] ? 'pip on' : 'pip') + (b.special ? ' special' : ''));
        pip.title = b.name + (defeated[b.key] ? ' - defeated' : ' - not yet');
        pips.appendChild(pip);
      });
      progress.appendChild(pips);
      progress.appendChild(el('span', 'count', e.bossesDefeated + '/' + data.bosses.length));
      progressCell.appendChild(progress);
      tr.appendChild(progressCell);

      // Equipped Materia Power: a flat number (with Deathblow it's the average;
      // hovering shows the range a fight can actually use).
      var powerCell = el('td', 'power-cell');
      var power = el('span', 'power-value', String(e.equippedValue));
      var lo = e.equippedMin === undefined ? e.equippedValue : e.equippedMin;
      var hi = e.equippedMax === undefined ? e.equippedValue : e.equippedMax;
      if (hi > lo) power.title = 'Average ' + e.equippedValue + ' (a fight can use ' + lo + '-' + hi + ')';
      powerCell.appendChild(power);
      tr.appendChild(powerCell);

      // Current Boss: the picture of whoever they're up to next.
      var bossCell = el('td');
      var current = el('div', 'current-boss');
      if (e.currentBoss && bossName[e.currentBoss]) {
        var img = el('img');
        img.src = 'assets/bosses/' + e.currentBoss + '.webp';
        img.alt = bossName[e.currentBoss];
        img.loading = 'lazy';
        current.appendChild(img);
        current.appendChild(el('span', 'current-boss-name', bossName[e.currentBoss]));
      } else {
        current.appendChild(el('span', 'current-boss-name cleared', 'All bosses cleared'));
      }
      bossCell.appendChild(current);
      tr.appendChild(bossCell);

      body.appendChild(tr);
    });
  }

  // ---- PVP tab: honourable battles, from the same hiscores.json ----
  var pvpBody = document.getElementById(p + 'pvp-body');
  var pvpStats = document.getElementById(p + 'pvp-stats');
  var pvpSearch = document.getElementById(p + 'pvp-search');

  function pvpOrder() {
    // Most honourable wins first, then most honourable battles, then name.
    return data.entries.slice().sort(function (a, b) {
      return (b.pvpWins || 0) - (a.pvpWins || 0) ||
        (b.pvpBattles || 0) - (a.pvpBattles || 0) ||
        a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
  }

  function renderPvp() {
    if (!pvpBody) return;
    var range = document.getElementById(p + 'pvp-range');
    if (range && data.pvpRange !== undefined) range.textContent = String(data.pvpRange);
    var updatedEl = document.getElementById(p + 'pvp-updated');
    if (updatedEl) updatedEl.textContent = frozen ? 'Final standings' : data.updatedAt && !data.sample ? 'Updated ' + timeAgo(data.updatedAt) : '';
    var pvpBanner = document.getElementById(p + 'pvp-banner');
    if (pvpBanner && data.sample) {
      pvpBanner.hidden = false;
      pvpBanner.textContent = 'Showing sample data. Real standings appear once the bot has exported its first snapshot.';
    }

    var ordered = pvpOrder();
    pvpStats.textContent = '';
    var totalWins = ordered.reduce(function (sum, e) { return sum + (e.pvpWins || 0); }, 0);
    var fighters = ordered.filter(function (e) { return (e.pvpBattles || 0) > 0; }).length;
    [
      [totalWins, 'honourable battles won'],
      [fighters, 'players with an honourable battle'],
    ].forEach(function (pair) {
      var box = el('div', 'stat');
      box.appendChild(el('div', 'value', String(pair[0])));
      box.appendChild(el('div', 'label', pair[1]));
      pvpStats.appendChild(box);
    });

    var query = (pvpSearch.value || '').trim().toLowerCase();
    pvpBody.textContent = '';
    var shown = [];
    ordered.forEach(function (e, i) {
      if (!query || e.name.toLowerCase().indexOf(query) !== -1) shown.push({ entry: e, rank: i + 1 });
    });
    if (shown.length === 0) {
      var empty = el('tr');
      var emptyCell = el('td', 'muted', ordered.length ? 'No players match that search.' : 'No honourable battles yet.');
      emptyCell.colSpan = 4;
      empty.appendChild(emptyCell);
      pvpBody.appendChild(empty);
      return;
    }
    shown.forEach(function (row) {
      var e = row.entry;
      var tr = el('tr', row.rank <= 3 && (e.pvpWins || 0) > 0 ? 'top' + row.rank : '');
      tr.appendChild(el('td', 'num rank', String(row.rank)));
      var nameCell = el('td');
      nameCell.appendChild(el('div', 'player', e.name));
      tr.appendChild(nameCell);
      tr.appendChild(el('td', 'num', String(e.pvpWins || 0)));
      tr.appendChild(el('td', 'num', String(e.pvpBattles || 0)));
      pvpBody.appendChild(tr);
    });
  }

  function show(json) {
    data = json;
    if (data.sample) {
      banner.hidden = false;
      banner.textContent = 'Showing sample data. Real standings appear once the bot has exported its first snapshot.';
    }
    updated.textContent = frozen ? 'Final standings' : data.updatedAt && !data.sample ? 'Updated ' + timeAgo(data.updatedAt) : '';
    renderStats();
    render();
    renderPvp();
    search.addEventListener('input', render);
    if (pvpSearch) pvpSearch.addEventListener('input', renderPvp);
  }

  fetch(url, { cache: 'no-cache' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(show)
    .catch(function () {
      var message = missing || 'Could not load the standings right now. Try again in a minute.';
      body.textContent = '';
      var row = el('tr');
      var cell = el('td', 'muted', message);
      cell.colSpan = 5;
      row.appendChild(cell);
      body.appendChild(row);
      if (pvpBody) {
        pvpBody.textContent = '';
        var pvpRow = el('tr');
        var pvpCell = el('td', 'muted', message);
        pvpCell.colSpan = 4;
        pvpRow.appendChild(pvpCell);
        pvpBody.appendChild(pvpRow);
      }
    });
}

mountBoards('', 'hiscores.json');
mountBoards('s1-', 'season1.json', 'The Season 1 standings have not been added yet.');
