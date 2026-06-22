const express = require('express');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function validateProcesses(rawProcesses, algorithm, timeQuantum) {
  if (!Array.isArray(rawProcesses) || rawProcesses.length === 0) {
    throw new Error('At least one process must be submitted.');
  }

  const processes = rawProcesses.map((process, index) => {
    const pid = String(process.pid ?? '').trim();
    const arrivalTime = Number(process.arrivalTime);
    const burstTime = Number(process.burstTime);
    const priority = process.priority !== undefined && process.priority !== null && process.priority !== ''
      ? Number(process.priority)
      : null;

    if (!pid) {
      throw new Error(`Process #${index + 1} is missing a PID.`);
    }

    if (!Number.isFinite(arrivalTime) || arrivalTime < 0 || !Number.isInteger(arrivalTime)) {
      throw new Error(`Process ${pid} has an invalid Arrival Time. Use a non-negative integer.`);
    }

    if (!Number.isFinite(burstTime) || burstTime <= 0 || !Number.isInteger(burstTime)) {
      throw new Error(`Process ${pid} has an invalid Burst Time. Use a positive integer.`);
    }

    if (algorithm === 'priority') {
      if (priority === null || !Number.isFinite(priority) || !Number.isInteger(priority)) {
        throw new Error(`Process ${pid} requires a valid Priority rank as an integer.`);
      }
    }

    return {
      pid,
      arrivalTime,
      burstTime,
      priority,
      originalIndex: index,
      remainingTime: burstTime,
      completionTime: 0,
      turnaroundTime: 0,
      waitingTime: 0,
    };
  });

  const duplicatePids = processes.map(p => p.pid).filter((value, index, self) => self.indexOf(value) !== index);
  if (duplicatePids.length) {
    throw new Error(`Duplicate PID values found: ${[...new Set(duplicatePids)].join(', ')}.`);
  }

  if (algorithm === 'rr') {
    if (!Number.isFinite(timeQuantum) || timeQuantum <= 0 || !Number.isInteger(timeQuantum)) {
      throw new Error('Time Quantum must be a positive integer for Round Robin scheduling.');
    }
  }

  return processes;
}

function addIdleSegment(sequence, start, end) {
  if (end > start) {
    sequence.push({ pid: 'Idle', label: 'Idle', start, end });
  }
}

function finalizeMetrics(processes) {
  processes.forEach(proc => {
    proc.turnaroundTime = proc.completionTime - proc.arrivalTime;
    proc.waitingTime = proc.turnaroundTime - proc.burstTime;
  });

  const avgTurnaroundTime = processes.reduce((sum, proc) => sum + proc.turnaroundTime, 0) / processes.length;
  const avgWaitingTime = processes.reduce((sum, proc) => sum + proc.waitingTime, 0) / processes.length;

  return {
    processes: processes
      .slice()
      .sort((a, b) => a.originalIndex - b.originalIndex)
      .map(proc => ({
        pid: proc.pid,
        arrivalTime: proc.arrivalTime,
        burstTime: proc.burstTime,
        priority: proc.priority,
        completionTime: proc.completionTime,
        turnaroundTime: proc.turnaroundTime,
        waitingTime: proc.waitingTime,
      })),
    averages: {
      avgTurnaroundTime: Number(avgTurnaroundTime.toFixed(2)),
      avgWaitingTime: Number(avgWaitingTime.toFixed(2)),
    },
  };
}

function scheduleFCFS(rawProcesses) {
  const processes = validateProcesses(rawProcesses, 'fcfs');
  const schedule = [];
  let currentTime = 0;

  const queue = [...processes].sort((a, b) => a.arrivalTime - b.arrivalTime || a.originalIndex - b.originalIndex);

  for (const proc of queue) {
    if (currentTime < proc.arrivalTime) {
      addIdleSegment(schedule, currentTime, proc.arrivalTime);
      currentTime = proc.arrivalTime;
    }

    const start = currentTime;
    const end = currentTime + proc.burstTime;
    schedule.push({ pid: proc.pid, label: proc.pid, start, end });
    proc.completionTime = end;
    currentTime = end;
  }

  const result = finalizeMetrics(processes);
  return { ...result, sequence: schedule };
}

function scheduleSJF(rawProcesses) {
  const processes = validateProcesses(rawProcesses, 'sjf');
  const schedule = [];
  let currentTime = 0;

  const arrivalQueue = [...processes].sort((a, b) => a.arrivalTime - b.arrivalTime || a.originalIndex - b.originalIndex);
  const readyQueue = [];
  let completed = 0;

  while (completed < processes.length) {
    while (arrivalQueue.length > 0 && arrivalQueue[0].arrivalTime <= currentTime) {
      readyQueue.push(arrivalQueue.shift());
    }

    if (readyQueue.length === 0) {
      const next = arrivalQueue.shift();
      addIdleSegment(schedule, currentTime, next.arrivalTime);
      currentTime = next.arrivalTime;
      readyQueue.push(next);
    }

    readyQueue.sort((a, b) => a.burstTime - b.burstTime || a.arrivalTime - b.arrivalTime || a.originalIndex - b.originalIndex);
    const proc = readyQueue.shift();
    const start = Math.max(currentTime, proc.arrivalTime);
    const end = start + proc.burstTime;

    if (start > currentTime) {
      addIdleSegment(schedule, currentTime, start);
    }

    schedule.push({ pid: proc.pid, label: proc.pid, start, end });
    proc.completionTime = end;
    currentTime = end;
    completed += 1;
  }

  const result = finalizeMetrics(processes);
  return { ...result, sequence: schedule };
}

function schedulePriority(rawProcesses) {
  const processes = validateProcesses(rawProcesses, 'priority');
  const schedule = [];
  let currentTime = 0;

  const arrivalQueue = [...processes].sort((a, b) => a.arrivalTime - b.arrivalTime || a.originalIndex - b.originalIndex);
  const readyQueue = [];
  let completed = 0;

  while (completed < processes.length) {
    while (arrivalQueue.length > 0 && arrivalQueue[0].arrivalTime <= currentTime) {
      readyQueue.push(arrivalQueue.shift());
    }

    if (readyQueue.length === 0) {
      const next = arrivalQueue.shift();
      addIdleSegment(schedule, currentTime, next.arrivalTime);
      currentTime = next.arrivalTime;
      readyQueue.push(next);
    }

    readyQueue.sort((a, b) => a.priority - b.priority || a.arrivalTime - b.arrivalTime || a.originalIndex - b.originalIndex);
    const proc = readyQueue.shift();
    const start = Math.max(currentTime, proc.arrivalTime);
    const end = start + proc.burstTime;

    if (start > currentTime) {
      addIdleSegment(schedule, currentTime, start);
    }

    schedule.push({ pid: proc.pid, label: proc.pid, start, end });
    proc.completionTime = end;
    currentTime = end;
    completed += 1;
  }

  const result = finalizeMetrics(processes);
  return { ...result, sequence: schedule };
}

function scheduleRoundRobin(rawProcesses, timeQuantum) {
  const processes = validateProcesses(rawProcesses, 'rr', timeQuantum);
  const schedule = [];
  let currentTime = 0;

  const arrivalQueue = [...processes].sort((a, b) => a.arrivalTime - b.arrivalTime || a.originalIndex - b.originalIndex);
  const readyQueue = [];

  while (arrivalQueue.length > 0 || readyQueue.length > 0) {
    if (readyQueue.length === 0) {
      const next = arrivalQueue.shift();
      if (currentTime < next.arrivalTime) {
        addIdleSegment(schedule, currentTime, next.arrivalTime);
        currentTime = next.arrivalTime;
      }
      readyQueue.push(next);
    }

    while (arrivalQueue.length > 0 && arrivalQueue[0].arrivalTime <= currentTime) {
      readyQueue.push(arrivalQueue.shift());
    }

    const proc = readyQueue.shift();
    const slice = Math.min(proc.remainingTime, timeQuantum);
    const start = currentTime;
    const end = currentTime + slice;

    schedule.push({ pid: proc.pid, label: proc.pid, start, end });
    proc.remainingTime -= slice;
    currentTime = end;

    while (arrivalQueue.length > 0 && arrivalQueue[0].arrivalTime <= currentTime) {
      readyQueue.push(arrivalQueue.shift());
    }

    if (proc.remainingTime > 0) {
      readyQueue.push(proc);
    } else {
      proc.completionTime = currentTime;
    }
  }

  const result = finalizeMetrics(processes);
  return { ...result, sequence: schedule };
}

app.post('/api/fcfs', (req, res) => {
  try {
    const payload = scheduleFCFS(req.body.processes);
    res.json(payload);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/sjf', (req, res) => {
  try {
    const payload = scheduleSJF(req.body.processes);
    res.json(payload);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/priority', (req, res) => {
  try {
    const payload = schedulePriority(req.body.processes);
    res.json(payload);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/api/rr', (req, res) => {
  try {
    const payload = scheduleRoundRobin(req.body.processes, Number(req.body.timeQuantum));
    res.json(payload);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.use((_, res) => {
  res.status(404).json({ error: 'Endpoint not found. Use the public dashboard or the /api endpoints.' });
});

app.listen(PORT, () => {
  console.log(`CPU Scheduling Simulator running at http://localhost:${PORT}`);
});
