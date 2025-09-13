
var global:Record<string,any> = {}

async function getData<TData>(storagekey:string, defaultData?:TData): Promise<TData> {
  if (global[storagekey]) {
    return global[storagekey]
  }
  const data = await browser.storage.local.get(storagekey)
  if (data[storagekey]) {
    const value = data[storagekey].valueOf() as TData
    global[storagekey] = value
    return value
  } else {
    global[storagekey] = defaultData
    return defaultData
  }
}

async function setData<TData>(storageKey:string, data:TData):Promise<void> {
  global[storageKey] = data
  await browser.storage.local.set({ [storageKey]: (data as any) });
}

export { getData, setData }