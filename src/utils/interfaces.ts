export interface Message<T = any> {
    type: string
    value?: T
}

// Para el objeto principal que contiene el array
export interface EmbedCollection {
    SUB: Server[];
}

// Para cada uno de los servidores dentro del array "SUB"
export interface Server {
    server:       string;
    title:        string;
    ads:          number;
    url?:         string; // La propiedad url es opcional
    allow_mobile: boolean;
    code:         string;
}

export interface Progress {
    progress:number
    total:number
}