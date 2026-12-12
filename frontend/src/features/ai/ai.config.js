export const AI_SCENARIOS = [
  {
    id: 'airport',
    title: 'Tại sân bay',
    description: 'Làm thủ tục, hỏi cổng lên máy bay hoặc tìm dịch vụ.',
    role: 'Bạn là khách du lịch; AI đóng vai nhân viên sân bay.',
    openingChinese: '您好，欢迎来到机场。请问您需要什么帮助？',
  },
  {
    id: 'hotel',
    title: 'Tại khách sạn',
    description: 'Nhận phòng, hỏi về phòng hoặc yêu cầu hỗ trợ.',
    role: 'Bạn là khách lưu trú; AI đóng vai nhân viên lễ tân.',
    openingChinese: '您好，欢迎来到酒店。请问您想办理入住吗？',
  },
  {
    id: 'restaurant',
    title: 'Tại nhà hàng',
    description: 'Đặt bàn, gọi món hoặc hỏi về thực đơn.',
    role: 'Bạn là khách hàng; AI đóng vai nhân viên phục vụ.',
    openingChinese: '您好，欢迎来到餐厅。请问您想吃什么？',
  },
  {
    id: 'shopping',
    title: 'Mua sắm',
    description: 'Hỏi giá, kích cỡ hoặc cách thanh toán.',
    role: 'Bạn là người mua hàng; AI đóng vai nhân viên cửa hàng.',
    openingChinese: '您好，欢迎光临。请问您想买什么？',
  },
  {
    id: 'directions',
    title: 'Hỏi đường',
    description: 'Hỏi cách đi tới một địa điểm gần đó.',
    role: 'Bạn là khách du lịch; AI đóng vai người dân địa phương.',
    openingChinese: '您好，请问您要去哪里？我可以告诉您怎么走。',
  },
  {
    id: 'transport',
    title: 'Phương tiện',
    description: 'Hỏi vé, tuyến đường hoặc cách di chuyển.',
    role: 'Bạn là hành khách; AI đóng vai nhân viên ga hoặc tài xế.',
    openingChinese: '您好，欢迎乘坐。请问您要去哪里？',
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
