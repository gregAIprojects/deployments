// This is a Vercel serverless function.
// It securely exposes the API_KEY environment variable to the frontend.
// This version includes more robust error handling and logging for easier debugging on Vercel.

export default function handler(req: any, res: any) {
  // Ensure the request is a GET request
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }

  const apiKey = process.env.API_KEY;
  
  if (apiKey) {
    // Successfully found the key, send it to the frontend
    res.status(200).json({ apiKey });
  } else {
    // Key not found. Log this error on the server (visible in Vercel logs)
    // and send a generic error to the client.
    console.error('Server-side error: API_KEY environment variable not found in Vercel project settings.');
    res.status(500).json({ error: 'API key is not configured on the server.' });
  }
}
