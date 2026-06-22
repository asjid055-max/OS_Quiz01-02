const processDataInput = document.getElementById("process-data");
const timeQuantumInput = document.getElementById("time-quantum");
const resultsContainer = document.getElementById("results");
const rrButton = document.getElementById("run-round-robin");
const priorityButton = document.getElementById("run-priority");
const fcfsButton = document.getElementById("run-fcfs");
const sjfButton = document.getElementById("run-sjf");

function parseInput(text) {
  return text
    .trim()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const parts = line.split(",").map((part) => part.trim());
      if (parts.length < 3) {
        throw new Error(`Invalid format on line ${index + 1}. Use: name, arrival, burst[, priority]`);
      }
      const [name, arrivalText, burstText, priorityText] = parts;
      const arrival = Number(arrivalText);
      const burst = Number(burstText);
      const priority = priorityText !== undefined ? Number(priorityText) : 0;
      if (Number.isNaN(arrival) || Number.isNaN(burst) || Number.isNaN(priority)) {
        throw new Error(`Invalid numeric value on line ${index + 1}.`);
      }
      return { name, arrival, burst, priority, remaining: burst };
    });
}

function getAverage(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function formatTable(headers, rows) {
  const headerRow = `<tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr>`;
  const bodyRows = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
    .join("");
  return `<table>${headerRow}${bodyRows}</table>`;
}

function renderResult(title, schedule, metrics) {
  const resultMetrics = Array.isArray(metrics) ? metrics : metrics.metrics;
  const avgTurnaround = metrics.avgTurnaround ?? getAverage(resultMetrics.map((m) => m.turnaround));
  const avgWaiting = metrics.avgWaiting ?? getAverage(resultMetrics.map((m) => m.waiting));
  const details = schedule
    .map((item) => `${item.name}: ${item.start} → ${item.end}`)
    .join("\n");
  const content = `
    <div class="result-block">
      <h3>${title}</h3>
      <pre>${details}</pre>
      ${formatTable(["Process", "Arrival", "Burst", "Start", "Finish", "Turnaround", "Waiting"],
        resultMetrics.map((metric) => [
          metric.name,
          metric.arrival,
          metric.burst,
          metric.start,
          metric.finish,
          metric.turnaround,
          metric.waiting,
        ])
      )}
      <p><strong>Average Turnaround:</strong> ${avgTurnaround.toFixed(2)}</p>
      <p><strong>Average Waiting:</strong> ${avgWaiting.toFixed(2)}</p>
    </div>
  `;

  resultsContainer.innerHTML = content;
}

function calculateMetrics(processes, schedule) {
  const metrics = processes.map((proc) => {
    const first = schedule.find((item) => item.name === proc.name);
    const finish = Math.max(...schedule.filter((item) => item.name === proc.name).map((i) => i.end));
    const start = first ? first.start : 0;
    const turnaround = finish - proc.arrival;
    const waiting = turnaround - proc.burst;
    return { name: proc.name, arrival: proc.arrival, burst: proc.burst, start, finish, turnaround, waiting };
  });
  const avgTurnaround = getAverage(metrics.map((m) => m.turnaround));
  const avgWaiting = getAverage(metrics.map((m) => m.waiting));
  Object.assign(metrics, { avgTurnaround, avgWaiting });
  return metrics;
}

function runFCFS(processes) {
  const sorted = [...processes].sort((a, b) => a.arrival - b.arrival);
  const schedule = [];
  let currentTime = 0;

  sorted.forEach((proc) => {
    currentTime = Math.max(currentTime, proc.arrival);
    schedule.push({ name: proc.name, start: currentTime, end: currentTime + proc.burst });
    currentTime += proc.burst;
  });

  return schedule;
}

function runSJF(processes) {
  const timeline = [];
  const ready = [];
  const remaining = processes.map((proc) => ({ ...proc }));
  let currentTime = 0;

  while (remaining.length > 0) {
    remaining.filter((proc) => proc.arrival <= currentTime).forEach((proc) => {
      if (!ready.includes(proc)) ready.push(proc);
    });

    if (ready.length === 0) {
      currentTime = Math.min(...remaining.map((proc) => proc.arrival));
      continue;
    }

    ready.sort((a, b) => a.burst - b.burst || a.arrival - b.arrival);
    const next = ready.shift();
    timeline.push({ name: next.name, start: currentTime, end: currentTime + next.burst });
    currentTime += next.burst;
    const index = remaining.indexOf(next);
    remaining.splice(index, 1);
  }

  return timeline;
}

function runPriority(processes) {
  const sorted = [...processes].sort((a, b) => a.arrival - b.arrival || a.priority - b.priority);
  const schedule = [];
  let currentTime = 0;

  while (sorted.length > 0) {
    const ready = sorted.filter((proc) => proc.arrival <= currentTime);
    if (ready.length === 0) {
      currentTime = Math.min(...sorted.map((proc) => proc.arrival));
      continue;
    }

    ready.sort((a, b) => a.priority - b.priority || a.arrival - b.arrival);
    const next = ready[0];
    schedule.push({ name: next.name, start: currentTime, end: currentTime + next.burst });
    currentTime += next.burst;
    const index = sorted.indexOf(next);
    sorted.splice(index, 1);
  }

  return schedule;
}

function runRoundRobin(processes, quantum) {
  const queue = [];
  const remaining = processes.map((proc) => ({ ...proc }));
  let currentTime = 0;
  const timeline = [];

  while (remaining.length > 0) {
    const arrived = remaining.filter((proc) => proc.arrival <= currentTime);
    if (arrived.length === 0) {
      currentTime = Math.min(...remaining.map((proc) => proc.arrival));
      continue;
    }

    const next = arrived.shift();
    const runTime = Math.min(quantum, next.remaining);
    timeline.push({ name: next.name, start: currentTime, end: currentTime + runTime });
    currentTime += runTime;
    next.remaining -= runTime;

    remaining.splice(remaining.indexOf(next), 1);
    if (next.remaining > 0) {
      next.arrival = currentTime;
      remaining.push(next);
    }
  }

  return timeline;
}

function runScheduler(scheduler, title) {
  try {
    const processes = parseInput(processDataInput.value);
    const schedule = scheduler(processes);
    const metrics = calculateMetrics(processes, schedule);
    renderResult(title, schedule, metrics);
  } catch (error) {
    resultsContainer.innerHTML = `<div class="result-block"><h3>Error</h3><pre>${error.message}</pre></div>`;
  }
}

rrButton.addEventListener("click", () => runScheduler((procs) => runRoundRobin(procs, Number(timeQuantumInput.value)), "Round Robin"));
priorityButton.addEventListener("click", () => runScheduler(runPriority, "Priority Scheduling"));
fcfsButton.addEventListener("click", () => runScheduler(runFCFS, "First Come First Serve"));
sjfButton.addEventListener("click", () => runScheduler(runSJF, "Shortest Job First"));
