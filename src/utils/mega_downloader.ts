// import { File } from "megajs";

// /**
//  * Descarga un archivo de Mega.nz y lo guarda en el sistema del usuario.
//  * @param megaUrl La URL del archivo de Mega.nz (enlace público).
//  * @param filename El nombre con el que se guardará el archivo. Si no se proporciona, se intentará obtener del enlace de Mega.
//  */
// export async function downloadMegaFile(megaUrl: string, filename?: string): Promise<void> {
//     try {
//         // Crea una instancia de File directamente desde la URL
//         const file = File.fromURL(megaUrl);

//         // Carga los atributos del archivo (nombre, tamaño, etc.)
//         await file.loadAttributes();

//         if (!file.name) {
//             throw new Error("No se pudo obtener el nombre del archivo de Mega.");
//         }

//         const finalFilename = filename || file.name;
//         const fileSize = file.size; // Tamaño total del archivo
//         let bytesLoaded = 0;
//         const chunks: Buffer[] = [];

//         console.log(`Iniciando descarga de: ${finalFilename} (${fileSize ? (fileSize / (1024 * 1024)).toFixed(2) + " MB" : "tamaño desconocido"})`);

//         // Obtiene el stream de descarga
//         const stream = file.download({});

//         // Escucha los eventos del stream para el progreso
//         stream.on("data", (chunk: Buffer) => {
//             bytesLoaded += chunk.length;
//             chunks.push(chunk);
//             if (fileSize) {
//                 const percentage = (bytesLoaded / fileSize) * 100;
//                 console.log(`Progreso de descarga: ${percentage.toFixed(2)}% (${(bytesLoaded / (1024 * 1024)).toFixed(2)} MB de ${(fileSize / (1024 * 1024)).toFixed(2)} MB)`);
//             } else {
//                 console.log(`Progreso de descarga: ${(bytesLoaded / (1024 * 1024)).toFixed(2)} MB descargados`);
//             }
//         });

//         await new Promise<void>((resolve, reject) => {
//             stream.on("end", () => {
//                 resolve();
//             });
//             stream.on("error", (error: Error) => {
//                 reject(error);
//             });
//         });

//         // Concatena los chunks en un solo Buffer
//         const data = Buffer.concat(chunks);

//         // Crea un Blob a partir del Buffer
//         const blob = new Blob([data], { type: file.type || "application/octet-stream" });

//         // Crea un enlace de descarga y simula un clic
//         const url = URL.createObjectURL(blob);
//         const a = document.createElement("a");
//         a.href = url;
//         a.download = finalFilename;
//         document.body.appendChild(a);
//         a.click();
//         document.body.removeChild(a);
//         URL.revokeObjectURL(url);

//         console.log(`Descarga de ${finalFilename} completada.`);
//     } catch (error) {
//         console.error("Error al descargar el archivo de Mega:", error);
//         throw error;
//     }
// }

// // Ejemplo de uso (esto iría en tu código donde quieras iniciar la descarga, por ejemplo, en un listener o en tu popup.tsx)
// // import { downloadMegaFile } from '../utils/mega_downloader';
// //
// // async function handleMegaDownload(megaLink: string) {
// //   try {
// //     await downloadMegaFile(megaLink);
// //     alert('Descarga iniciada!');
// //   } catch (error) {
// //     alert('Error al iniciar la descarga.');
// //   }
// // }
// //
// // // Para probar, puedes llamar a handleMegaDownload con una URL de Mega real.
// // // Por ejemplo: handleMegaFile('https://mega.nz/file/YOUR_FILE_ID#YOUR_FILE_KEY');
