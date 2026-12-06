class QueueNode {
  constructor(value) {
    this.value = value;
    this.next = null;
  }
}

export class Queue {
  #head = null;
  #tail = null;
  #size = 0;

  enqueue(item) {
    const node = new QueueNode(item);
    if (this.#tail === null) {
      this.#head = node;
      this.#tail = node;
    } else {
      this.#tail.next = node;
      this.#tail = node;
    }
    this.#size += 1;
    return this.#size;
  }

  dequeue() {
    if (this.#head === null) {
      return undefined;
    }
    const removed = this.#head;
    this.#head = removed.next;
    if (this.#head === null) {
      this.#tail = null;
    }
    removed.next = null;
    this.#size -= 1;
    return removed.value;
  }

  peek() {
    return this.#head ? this.#head.value : undefined;
  }

  toArray() {
    const items = [];
    for (let node = this.#head; node; node = node.next) {
      items.push(node.value);
    }
    return items;
  }

  get size() {
    return this.#size;
  }

  isEmpty() {
    return this.#size === 0;
  }
}