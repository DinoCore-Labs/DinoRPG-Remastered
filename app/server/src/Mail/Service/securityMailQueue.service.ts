type SecurityTask = () => Promise<void>;

const queue: SecurityTask[] = [];

const MAX_QUEUE_SIZE = 64;
const MAX_CONCURRENT_TASKS = 2;

let running = 0;

function processQueue(): void {
	while (running < MAX_CONCURRENT_TASKS && queue.length > 0) {
		const task = queue.shift();
		if (!task) {
			return;
		}
		running++;
		void Promise.resolve()
			.then(task)
			.catch(() => {
				// Les erreurs sont journalisées sans données
				// personnelles par le contrôleur appelant.
			})
			.finally(() => {
				running--;
				setImmediate(processQueue);
			});
	}
}

export function enqueueSecurityTask(task: SecurityTask): boolean {
	if (queue.length + running >= MAX_QUEUE_SIZE) {
		return false;
	}
	queue.push(task);
	setImmediate(processQueue);
	return true;
}
