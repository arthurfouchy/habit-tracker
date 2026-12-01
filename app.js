import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config.js";

const $ = (selector) => document.querySelector(selector);
const authScreen = $("#auth-screen");
const app = $("#app");
const drawer = $("#drawer");
const overlay = $("#drawer-overlay");
const dialog = $("#edit-dialog");
const today = dateKey(new Date());
const state = {
  client: null,
  user: null,
  habits: [],
  completions: new Set(),
  tasks: [],
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  editing: null,
};

function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function safeText(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function setAuthMessage(message, isError = false) {
  const element = $("#auth-message");
  element.textContent = message;
  element.classList.toggle("error", isError);
}

function setAppMessage(message) {
  const element = $("#app-message");
  element.textContent = message;
  element.hidden = !message;
}

function scheduledOn(habit, date) {
  return habit.scheduled_days.includes(date.getDay());
}

function completionKey(habitId, day) {
  return `${habitId}:${day}`;
}

function dueHabits(day) {
  return state.habits.filter((habit) => scheduledOn(habit, day));
}

function isDayComplete(day) {
  const due = dueHabits(day);
  return due.length > 0 && due.every((habit) => state.completions.has(completionKey(habit.id, dateKey(day))));
}

function calculateStreak() {
  let cursor = new Date();
  if (dueHabits(cursor).length && !isDayComplete(cursor)) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  for (let i = 0; i < 366; i += 1) {
    const due = dueHabits(cursor);
    if (due.length && !isDayComplete(cursor)) break;
    if (due.length) streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function formatLongDate(date) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(date);
}

function formatTime(time) {
  return time ? time.slice(0, 5) : "Sem horário";
}

function showApp() {
  authScreen.hidden = true;
  app.hidden = false;
  $("#today-label").textContent = formatLongDate(new Date());
  $("#drawer-date").textContent = formatLongDate(new Date());
  loadData();
}

function showAuth() {
  app.hidden = true;
  authScreen.hidden = false;
}

async function loadData() {
  const since = new Date();
  since.setDate(since.getDate() - 365);
  const [habitsResult, completionsResult, tasksResult] = await Promise.all([
    state.client.from("habits").select("*").eq("archived", false).order("created_at"),
    state.client.from("habit_completions").select("habit_id, completed_on").gte("completed_on", dateKey(since)).lte("completed_on", today),
    state.client.from("tasks").select("*").eq("due_on", today).order("created_at"),
  ]);
  const error = habitsResult.error || completionsResult.error || tasksResult.error;
  if (error) {
    setAppMessage(`Não foi possível carregar seus dados: ${error.message}`);
    return;
  }
  setAppMessage("");
  state.habits = habitsResult.data;
  state.completions = new Set(completionsResult.data.map((item) => completionKey(item.habit_id, item.completed_on)));
  state.tasks = tasksResult.data;
  render();
}

function render() {
  const currentStreak = calculateStreak();
  const due = dueHabits(new Date());
  const completed = due.filter((habit) => state.completions.has(completionKey(habit.id, today))).length;
  const ratio = due.length ? completed / due.length : 0;
  $("#streak-count").textContent = String(currentStreak);
  $("#streak-caption").textContent = currentStreak
    ? (currentStreak === 1 ? "Um dia de cada vez. Você conseguiu." : "Sua constância está criando raízes.")
    : "Toda jornada começa com um dia.";
  $("#streak-subtitle").textContent = currentStreak
    ? "Continue no seu ritmo. O próximo passo é hoje."
    : "Cuide do que importa hoje. Amanhã vem depois.";
  $("#flame-wrap").className = `flame-wrap level-${currentStreak >= 30 ? 3 : currentStreak >= 7 ? 2 : currentStreak >= 2 ? 1 : 0}`;
  $("#progress-count").textContent = `${completed} de ${due.length}`;
  $("#progress-bar").style.width = `${ratio * 100}%`;
  $("#progress-note").textContent = due.length
    ? (completed === due.length ? "Tudo cumprido. Sua chama está acesa." : "Cada pequeno passo conta.")
    : "Hoje é um dia de pausa. Aproveite para recarregar.";
  $("#empty-habits").hidden = due.length > 0;
  $("#habit-list").innerHTML = due.map((habit) => {
    const isComplete = state.completions.has(completionKey(habit.id, today));
    return `<article class="habit-row${isComplete ? " done" : ""}">
      <button class="check-button${isComplete ? " checked" : ""}" data-complete-habit="${habit.id}" aria-label="${isComplete ? "Desmarcar" : "Marcar"} ${safeText(habit.name)}" aria-pressed="${isComplete}"></button>
      <div class="habit-info"><p class="habit-name">${safeText(habit.name)}</p><p class="habit-meta">${formatTime(habit.reminder_time)}</p></div>
      <button class="row-edit" data-edit-habit="${habit.id}" aria-label="Editar ${safeText(habit.name)}">···</button>
    </article>`;
  }).join("");
  $("#empty-tasks").hidden = state.tasks.length > 0;
  $("#task-list").innerHTML = state.tasks.map((task) => `<article class="habit-row${task.completed_at ? " done" : ""}">
    <button class="check-button${task.completed_at ? " checked" : ""}" data-complete-task="${task.id}" aria-label="${task.completed_at ? "Desmarcar" : "Marcar"} ${safeText(task.title)}" aria-pressed="${Boolean(task.completed_at)}"></button>
    <div class="habit-info"><p class="habit-name">${safeText(task.title)}</p><p class="habit-meta">Tarefa de hoje</p></div>
    <button class="row-edit" data-edit-task="${task.id}" aria-label="Editar ${safeText(task.title)}">···</button>
  </article>`).join("");
  renderCalendar();
}

function renderCalendar() {
  const month = state.month;
  $("#calendar-month").textContent = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(month);
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(firstDay);
  start.setDate(1 - firstDay.getDay());
  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    const key = dateKey(day);
    const due = dueHabits(day);
    const doneCount = due.filter((habit) => state.completions.has(completionKey(habit.id, key))).length;
    const classes = ["calendar-day"];
    if (day.getMonth() !== month.getMonth()) classes.push("outside");
    if (key === today) classes.push("today");
    if (due.length && doneCount === due.length) classes.push("complete");
    else if (doneCount) classes.push("partial");
    cells.push(`<span class="${classes.join(" ")}" aria-label="${safeText(formatLongDate(day))}${due.length ? `, ${doneCount} de ${due.length} hábitos` : ", dia de pausa"}">${day.getDate()}</span>`);
  }
  $("#calendar-days").innerHTML = cells.join("");
}

function setDrawerTab(tab) {
  const showHistory = tab === "history";
  $("#today-tab").classList.toggle("active", !showHistory);
  $("#today-tab").setAttribute("aria-selected", String(!showHistory));
  $("#history-tab").classList.toggle("active", showHistory);
  $("#history-tab").setAttribute("aria-selected", String(showHistory));
  $("#today-panel").hidden = showHistory;
  $("#history-panel").hidden = !showHistory;
}

function openDrawer(tab = "today") {
  setDrawerTab(tab);
  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeDrawer() {
  drawer.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  overlay.hidden = true;
  document.body.style.overflow = "";
}

function openEditor(type, item = null) {
  state.editing = { type, item };
  const isHabit = type === "habit";
  $("#dialog-eyebrow").textContent = `${item ? "EDITAR" : "NOVO"} ${isHabit ? "HÁBITO" : "TAREFA"}`;
  $("#dialog-title").textContent = item ? "Ajuste sua rotina." : (isHabit ? "Um passo de cada vez." : "Tire da cabeça. Ponha no papel.");
  $("#item-name").value = item ? (isHabit ? item.name : item.title) : "";
  $("#habit-fields").hidden = !isHabit;
  $("#task-fields").hidden = isHabit;
  $("#delete-item").hidden = !item;
  $("#form-error").textContent = "";
  $("#reminder-time").value = isHabit && item?.reminder_time ? item.reminder_time.slice(0, 5) : "";
  $("#task-date").value = !isHabit && item ? item.due_on : today;
  document.querySelectorAll('input[name="day"]').forEach((input) => {
    input.checked = isHabit ? (item ? item.scheduled_days.includes(Number(input.value)) : true) : false;
  });
  dialog.showModal();
  $("#item-name").focus();
}

async function saveItem(event) {
  event.preventDefault();
  const { type, item } = state.editing;
  const isHabit = type === "habit";
  const name = $("#item-name").value.trim();
  const payload = isHabit
    ? {
      user_id: state.user.id,
      name,
      scheduled_days: [...document.querySelectorAll('input[name="day"]:checked')].map((input) => Number(input.value)),
      reminder_time: $("#reminder-time").value || null,
    }
    : { user_id: state.user.id, title: name, due_on: $("#task-date").value };
  if (!name || (isHabit && payload.scheduled_days.length === 0)) {
    $("#form-error").textContent = !name ? "Escreva um nome para continuar." : "Escolha ao menos um dia da semana.";
    return;
  }
  const table = isHabit ? "habits" : "tasks";
  const result = item
    ? await state.client.from(table).update(payload).eq("id", item.id)
    : await state.client.from(table).insert(payload);
  if (result.error) {
    $("#form-error").textContent = `Não foi possível salvar: ${result.error.message}`;
    return;
  }
  dialog.close();
  await loadData();
}

async function deleteItem() {
  const { type, item } = state.editing;
  const table = type === "habit" ? "habits" : "tasks";
  const result = await state.client.from(table).delete().eq("id", item.id);
  if (result.error) {
    $("#form-error").textContent = `Não foi possível excluir: ${result.error.message}`;
    return;
  }
  dialog.close();
  await loadData();
}

async function toggleHabit(id) {
  const key = completionKey(id, today);
  const isComplete = state.completions.has(key);
  const request = isComplete
    ? state.client.from("habit_completions").delete().eq("habit_id", id).eq("completed_on", today)
    : state.client.from("habit_completions").insert({ user_id: state.user.id, habit_id: id, completed_on: today });
  const { error } = await request;
  if (error) {
    setAppMessage(`Não foi possível atualizar o hábito: ${error.message}`);
    return;
  }
  await loadData();
}

async function toggleTask(id) {
  const task = state.tasks.find((item) => item.id === id);
  const { error } = await state.client.from("tasks").update({ completed_at: task.completed_at ? null : new Date().toISOString() }).eq("id", id);
  if (error) {
    setAppMessage(`Não foi possível atualizar a tarefa: ${error.message}`);
    return;
  }
  await loadData();
}

function bindEvents() {
  $("#login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    setAuthMessage("Enviando link de acesso…");
    const { error } = await state.client.auth.signInWithOtp({
      email: $("#email").value.trim(),
      options: { emailRedirectTo: window.location.origin + window.location.pathname },
    });
    setAuthMessage(error ? `Não foi possível enviar o link: ${error.message}` : "Confira sua caixa de entrada para entrar.", Boolean(error));
  });
  $("#sign-out").addEventListener("click", async () => {
    const { error } = await state.client.auth.signOut();
    if (error) setAppMessage(`Não foi possível sair: ${error.message}`);
  });
  $("#open-drawer").addEventListener("click", () => openDrawer());
  $("#checklist-cta").addEventListener("click", () => openDrawer());
  $("#close-drawer").addEventListener("click", closeDrawer);
  overlay.addEventListener("click", closeDrawer);
  $("#today-tab").addEventListener("click", () => setDrawerTab("today"));
  $("#history-tab").addEventListener("click", () => setDrawerTab("history"));
  $("#add-habit").addEventListener("click", () => openEditor("habit"));
  $("#add-task").addEventListener("click", () => openEditor("task"));
  $("#dialog-close").addEventListener("click", () => dialog.close());
  $("#edit-form").addEventListener("submit", saveItem);
  $("#delete-item").addEventListener("click", deleteItem);
  $("#previous-month").addEventListener("click", () => {
    state.month = new Date(state.month.getFullYear(), state.month.getMonth() - 1, 1);
    renderCalendar();
  });
  $("#next-month").addEventListener("click", () => {
    state.month = new Date(state.month.getFullYear(), state.month.getMonth() + 1, 1);
    renderCalendar();
  });
  $("#habit-list").addEventListener("click", (event) => {
    const completeButton = event.target.closest("[data-complete-habit]");
    const editButton = event.target.closest("[data-edit-habit]");
    if (completeButton) toggleHabit(completeButton.dataset.completeHabit);
    if (editButton) openEditor("habit", state.habits.find((habit) => habit.id === editButton.dataset.editHabit));
  });
  $("#task-list").addEventListener("click", (event) => {
    const completeButton = event.target.closest("[data-complete-task]");
    const editButton = event.target.closest("[data-edit-task]");
    if (completeButton) toggleTask(completeButton.dataset.completeTask);
    if (editButton) openEditor("task", state.tasks.find((task) => task.id === editButton.dataset.editTask));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeDrawer();
  });
}

bindEvents();

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  $("#setup-notice").hidden = false;
} else {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  state.client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  $("#login-form").hidden = false;
  state.client.auth.onAuthStateChange((_event, session) => {
    state.user = session?.user ?? null;
    if (state.user) {
      setAuthMessage("");
      showApp();
    } else {
      closeDrawer();
      showAuth();
    }
  });
  state.client.auth.getSession().then(({ data, error }) => {
    if (error) setAuthMessage(`Não foi possível verificar a sessão: ${error.message}`, true);
    if (data.session?.user) {
      state.user = data.session.user;
      showApp();
    }
  });
}
