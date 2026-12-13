// Classes too big for one file keep groups of their methods in files of their own, as objects of functions that
// take the instance as `this`. addMethods puts them on the class's prototype the way methods written in the class
// would be (not enumerable), and the class declares them through an interface of the same name.

export function addMethods(cls: { prototype: object }, methods: object) {
  for (const [name, fn] of Object.entries(methods)) {
    if (Object.prototype.hasOwnProperty.call(cls.prototype, name)) throw new Error(`addMethods: ${name} is already a method`);
    Object.defineProperty(cls.prototype, name, { value: fn, writable: true, configurable: true, enumerable: false });
  }
}
