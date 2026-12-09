export const AI_SCENARIOS = [
  {
    id: 'airport',
    title: 'Tại sân bay',
    description: 'Làm thủ tục, hỏi cổng lên máy bay hoặc tìm dịch vụ.',
    role: 'Bạn là khách du lịch; AI đóng vai nhân viên sân bay.',
  },
  {
    id: 'hotel',
    title: 'Tại khách sạn',
    description: 'Nhận phòng, hỏi về phòng hoặc yêu cầu hỗ trợ.',
    role: 'Bạn là khách lưu trú; AI đóng vai nhân viên lễ tân.',
  },
  {
    id: 'restaurant',
    title: 'Tại nhà hàng',
    description: 'Đặt bàn, gọi món hoặc hỏi về thực đơn.',
    role: 'Bạn là khách hàng; AI đóng vai nhân viên phục vụ.',
  },
  {
    id: 'shopping',
    title: 'Mua sắm',
    description: 'Hỏi giá, kích cỡ hoặc cách thanh toán.',
    role: 'Bạn là người mua hàng; AI đóng vai nhân viên cửa hàng.',
  },
  {
    id: 'directions',
    title: 'Hỏi đường',
    description: 'Hỏi cách đi tới một địa điểm gần đó.',
    role: 'Bạn là khách du lịch; AI đóng vai người dân địa phương.',
  },
  {
    id: 'transport',
    title: 'Phương tiện',
    description: 'Hỏi vé, tuyến đường hoặc cách di chuyển.',
    role: 'Bạn là hành khách; AI đóng vai nhân viên ga hoặc tài xế.',
  },
];

export const AI_EXAMPLES = [
  'Tôi muốn đặt phòng khách sạn bằng tiếng Trung.',
  'Hãy giúp tôi gọi món ở nhà hàng.',
  'Tôi nên nói gì khi muốn hỏi đường?',
];

export function findScenario(scenarioId) {
  return AI_SCENARIOS.find((scenario) => scenario.id === scenarioId);
}
