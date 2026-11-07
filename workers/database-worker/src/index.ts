interface Env extends Cloudflare.Env {
  API_SECRET: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Health check công khai để kiểm tra trạng thái Worker
    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        const result = await env.DB.prepare("SELECT 1 AS status").first();

        return Response.json({
          success: true,
          message: "Database connection successful",
          database: result
        });
      } catch (error) {
        return Response.json(
          {
            success: false,
            message: "Database connection failed"
          },
          { status: 500 }
        );
      }
    }

    // Các API còn lại yêu cầu xác thực Backend
    const authorization = request.headers.get("Authorization");

    if (authorization !== `Bearer ${env.API_SECRET}`) {
      return Response.json(
        {
          success: false,
          message: "Unauthorized"
        },
        { status: 401 }
      );
    }

    return Response.json(
      {
        success: false,
        message: "API endpoint not found"
      },
      { status: 404 }
    );
  }
};
